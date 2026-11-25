// Core logic, independent of Cloudflare so it can be unit-tested in Node.
//
// Comment flow (one private reply per comment, Meta rule):
//   step none    -> text + link
//   step opening -> opening message + postback button  -> tap -> link
//   step follow  -> "follow first" message + button    -> tap -> follow check -> link (or ask again)
//   step email   -> "reply with your email"            -> DM with an email -> saved as lead -> link
// DM keyword flow: same steps, but the conversation is already open so no opening button is needed.
import { matchesKeyword } from './keywords.js';
import { msg } from './meta.js';
import { MAX_LINKS } from './config.js';

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
export const PRIVATE_REPLY_WINDOW = 7 * DAY; // Meta: private reply within 7 days of the comment
const EXPIRY_MARGIN = HOUR;                  // stop retrying an hour before the cut-off
export const POSTBACK_PREFIX = 'go:';
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

function isRateLimitError(err) {
  if (err?.status === 429) return true;
  return /"code"\s*:\s*(4|17|32|613)\b/.test(String(err?.body ?? ''));
}

function describe(err) {
  return `${err?.message ?? err}${err?.body ? `: ${String(err.body).slice(0, 300)}` : ''}`;
}

const keywordOk = (a, text) => a.keywordMode === 'any' || matchesKeyword(text, a.keywords);

// Synchronous match (used by tests and as the fast path). "next" automations match only once bound.
export function pickAutomation(automations, { mediaId, text }) {
  return automations.find(
    (a) => a.enabled && a.commentTrigger !== false && keywordOk(a, text) && (a.postMode === 'any' || a.mediaIds.includes(mediaId)),
  );
}

// Like pickAutomation, but binds a "next post" automation to the first post published after it was created.
async function resolveAutomation({ store, meta, config, now }, { mediaId, text }) {
  let mediaTime;
  for (const a of config.automations) {
    if (!a.enabled || a.commentTrigger === false || !keywordOk(a, text)) continue;
    if (a.postMode === 'any' || a.mediaIds.includes(mediaId)) return a;
    if (a.postMode === 'next' && a.mediaIds.length === 0 && mediaId) {
      if (mediaTime === undefined) {
        try {
          mediaTime = Date.parse((await meta.getMedia(mediaId)).timestamp) || null;
        } catch {
          mediaTime = null;
        }
      }
      if (mediaTime && mediaTime >= a.activeSince) {
        a.mediaIds = [mediaId];
        await store.saveAutomation(a, now());
        return a;
      }
    }
  }
  return undefined;
}

export function pickDmAutomation(automations, text) {
  // An empty keyword list must NOT match every DM, so DM triggers need specific keywords.
  return automations.find((a) => a.enabled && a.dmTrigger && a.keywordMode === 'specific' && a.keywords.length > 0 && matchesKeyword(text, a.keywords));
}

// Link the person receives. With baseUrl set it goes through /go/<id> so clicks are counted.
export function linkFor(automation, config, who, index = 0) {
  const target = automation.links?.[index]?.url ?? (index === 0 ? automation.link : null);
  if (!target) return null;
  if (!config.baseUrl) return target;
  const u = new URL(`${config.baseUrl}/go/${encodeURIComponent(automation.id)}`);
  if (index) u.searchParams.set('l', String(index));
  if (who) u.searchParams.set('u', who);
  return u.toString();
}

// Tracked URLs for every link of the automation, in order.
function trackedLinks(automation, config, who) {
  const links = automation.links?.length ? automation.links : automation.link ? [{ title: automation.linkLabel, url: automation.link }] : [];
  return links.map((l, i) => ({ title: l.title || 'Buka link', url: linkFor(automation, config, who, i) }));
}

// Plain-text version (fallback when Meta refuses buttons): message + one URL per line.
export function dmBody(automation, url = automation.link, config = null, who = null) {
  const urls = config ? trackedLinks(automation, config, who).map((l) => l.url) : url ? [url] : [];
  return urls.length ? `${automation.dmText}\n${urls.join('\n')}` : automation.dmText;
}

const SYSTEM_TEXT = {
  notEmail: {
    id: 'Hmm, sepertinya itu bukan email 🙏 Coba ketik lagi ya, contoh: nama@gmail.com',
    en: "Hmm, that doesn't look like an email 🙏 Please try again, e.g. name@gmail.com",
  },
  visitProfile: { id: 'Lihat profil', en: 'Visit profile' },
  followButton: { id: 'Follow @promptedsite', en: 'Follow @promptedsite' },
  notFollowing: {
    id: 'Sepertinya kamu belum follow 🙏 Follow dulu ya, lalu tekan tombol di bawah lagi untuk dapat linknya.',
    en: "It looks like you haven't followed yet 🙏 Follow first, then tap the button below again to get the link.",
  },
};

// The DM that carries the links, as {primary (buttons), fallback (text + URLs)}.
// Step "ask": the follow request goes on top and a "Follow" profile button is added (no gate).
function linkMessage(a, config, who) {
  const links = trackedLinks(a, config, who);
  const ask = a.step.type === 'ask';
  const intro = ask && a.step.text ? `${a.step.text}\n\n` : '';
  const text = intro + a.dmText;
  const buttons = links.map((l) => ({ type: 'web_url', title: l.title, url: l.url }));
  if (ask && a.step.profileUrl && buttons.length < MAX_LINKS) {
    buttons.push({ type: 'web_url', title: a.step.buttonLabel || SYSTEM_TEXT.followButton[a.lang ?? 'id'], url: a.step.profileUrl });
  }
  const fallback = intro + dmBody(a, null, config, who);
  // Button template text is limited to 640 characters: longer messages go as text.
  if (!buttons.length || text.length > 640) return { primary: fallback, fallback: null };
  return { primary: msg.buttons(text, buttons), fallback };
}

// The follow-gate message: "visit profile" button + "I'm following" button.
function followMessage(a, retry = false) {
  const buttons = [];
  if (a.step.profileUrl) buttons.push({ type: 'web_url', title: SYSTEM_TEXT.visitProfile[a.lang ?? 'id'], url: a.step.profileUrl });
  buttons.push({ type: 'postback', title: a.step.buttonLabel || 'Sudah follow', payload: POSTBACK_PREFIX + a.id });
  const text = retry ? a.step.retryText || SYSTEM_TEXT.notFollowing[a.lang ?? 'id'] : a.step.text;
  return msg.buttons(text, buttons);
}

// Sends `primary`; if Meta refuses it (not a rate limit), sends `fallback` instead.
// Returns a note when the fallback was used.
async function sendWithFallback(send, primary, fallback) {
  try {
    await send(primary);
    return null;
  } catch (err) {
    if (isRateLimitError(err) || !fallback) throw err;
    await send(fallback);
    return `Button refused, sent text instead: ${describe(err)}`;
  }
}

async function sendPrivate({ store, meta, config, now }, commentId, automation, fromId) {
  const t = now();
  const used = await store.countPrivateSince(t - HOUR);
  if (used >= config.hourlyLimit) {
    await store.update(commentId, { status: 'queued', detail: 'Hourly private-reply limit reached; will retry', updated_at: t });
    return 'queued';
  }
  const text = dmBody(automation, null, config, fromId);
  const send = (m) => meta.privateReply(commentId, m);
  const { type, text: stepText, buttonLabel } = automation.step;
  try {
    let detail = null;
    if (type === 'follow') {
      detail = await sendWithFallback(send, followMessage(automation), text);
    } else if (type === 'opening') {
      detail = await sendWithFallback(send, msg.postbackButton(stepText, buttonLabel, POSTBACK_PREFIX + automation.id), text);
    } else if (type === 'email') {
      await send(stepText);
      if (fromId) await store.setPending(fromId, automation.id, t);
    } else {
      // No gate ("none" / "ask"): the DM text with the links as buttons (text + URLs if Meta refuses buttons).
      const m = linkMessage(automation, config, fromId);
      detail = await sendWithFallback(send, m.primary, m.fallback);
    }
    // In test mode nothing was sent: keep it out of "sent" (stats, hourly limit, once-per-user).
    if (meta.dryRun) await store.update(commentId, { status: 'dry_run', detail, updated_at: t });
    else await store.update(commentId, { status: 'sent', sent_at: t, detail, updated_at: t });
    return 'sent';
  } catch (err) {
    if (isRateLimitError(err)) {
      await store.update(commentId, { status: 'queued', detail: `Rate limited by Meta: ${describe(err)}`, updated_at: t });
      return 'queued';
    }
    await store.update(commentId, { status: 'failed', detail: describe(err), updated_at: t });
    return 'failed';
  }
}

const okStatus = (meta) => (meta.dryRun ? 'dry_run' : 'sent');

async function sendLink({ store, meta, config, now }, igsid, a) {
  try {
    const m = linkMessage(a, config, igsid);
    await sendWithFallback((x) => meta.sendMessage(igsid, x), m.primary, m.fallback);
    await store.logEvent({ automationId: a.id, igsid, kind: 'link', status: okStatus(meta), now: now() });
    return 'link';
  } catch (err) {
    await store.logEvent({ automationId: a.id, igsid, kind: 'link', status: 'failed', detail: describe(err), now: now() });
    return 'failed';
  }
}

// After a button tap (or a DM keyword): follow check when the step asks for it, then the link.
export async function deliverLink(ctx, igsid, a) {
  const { store, meta, now } = ctx;
  if (a.step.type !== 'follow') {
    await store.touchContact({ igsid, now: now() });
    return sendLink(ctx, igsid, a);
  }
  let follows = null;
  let username = null;
  try {
    const u = await meta.getUser(igsid);
    username = u.username ?? null;
    follows = u.is_user_follow_business === true ? 1 : u.is_user_follow_business === false ? 0 : null;
  } catch (err) {
    // Can't check: don't punish the person, send the link and note why.
    await store.logEvent({ automationId: a.id, igsid, kind: 'follow_gate', status: 'failed', detail: `Follow check failed: ${describe(err)}`, now: now() });
  }
  await store.touchContact({ igsid, username, follows, now: now() });
  if (follows !== 0) return sendLink(ctx, igsid, a);
  try {
    await meta.sendMessage(igsid, followMessage(a, true));
    await store.logEvent({ automationId: a.id, igsid, kind: 'follow_gate', status: okStatus(meta), now: now() });
  } catch (err) {
    await store.logEvent({ automationId: a.id, igsid, kind: 'follow_gate', status: 'failed', detail: describe(err), now: now() });
  }
  return 'follow_gate';
}

async function askEmail(ctx, igsid, a) {
  const { store, meta, now } = ctx;
  try {
    await meta.sendMessage(igsid, a.step.text);
    await store.setPending(igsid, a.id, now());
    await store.logEvent({ automationId: a.id, igsid, kind: 'email_ask', status: okStatus(meta), now: now() });
    return 'email_ask';
  } catch (err) {
    await store.logEvent({ automationId: a.id, igsid, kind: 'email_ask', status: 'failed', detail: describe(err), now: now() });
    return 'failed';
  }
}

// The person replied while we were waiting for their email.
async function handleEmailReply(ctx, igsid, contact, text) {
  const { store, meta, config, now } = ctx;
  const [automationId, retry] = String(contact.pending).split('#');
  const a = config.automations.find((x) => x.id === automationId);
  if (!a) {
    await store.setPending(igsid, null, now());
    return null;
  }
  const email = text.match(EMAIL_RE)?.[0]?.toLowerCase();
  if (email) {
    await store.saveEmail(igsid, email, now());
    await store.logEvent({ automationId: a.id, igsid, kind: 'email', status: 'ok', now: now() });
    return sendLink(ctx, igsid, a);
  }
  if (retry) {
    // Second non-email reply: stop asking so the bot never loops.
    await store.setPending(igsid, null, now());
    return 'email_gave_up';
  }
  await meta.sendMessage(igsid, SYSTEM_TEXT.notEmail[a.lang ?? 'id']);
  await store.setPending(igsid, `${a.id}#retry`, now());
  return 'email_retry';
}

const norm = (s) => String(s).trim().toLowerCase().replace(/[.!\s]+$/u, '');
const FOLLOW_WORDS = ['following', 'followed', 'done', 'sudah', 'sudah follow', 'udah', 'udah follow'];

// Was this DM text a tap on the button of the automation this person last commented on?
// (Button title, or for the follow gate one of a few "I did it" words.)
async function tappedButton({ store, config, now }, igsid, text) {
  const id = await store.lastCommentAutomation(igsid, now() - 7 * DAY);
  const a = id && config.automations.find((x) => x.id === id && x.enabled);
  if (!a || !['follow', 'opening'].includes(a.step.type)) return null;
  const t = norm(text);
  if (t === norm(a.step.buttonLabel || 'Sudah follow')) return a;
  return a.step.type === 'follow' && FOLLOW_WORDS.includes(t) ? a : null;
}

// Reads new incoming DMs from the inbox and handles them like messaging webhooks.
// `cursor` = {t, ids}: the newest message time already handled and the message ids at that time.
// Messages older than `maxAge` are never replayed (first run, or after a long gap).
export async function pollInbox(deps, cursor, maxAge = 2 * 60 * 1000) {
  const { store, meta, config, now = () => Date.now() } = deps;
  const ctx = { store, meta, config, now };
  const floor = now() - maxAge;
  let cur = cursor && cursor.t >= floor ? cursor : { t: floor, ids: [] };
  const fresh = (await meta.listInbox())
    .filter((m) => m.at > cur.t || (m.at === cur.t && !cur.ids.includes(m.mid)))
    .sort((a, b) => a.at - b.at);
  const results = [];
  for (const m of fresh) {
    try {
      await handleMessaging({ sender: { id: m.from }, message: { mid: m.mid, text: m.text }, polled: true, at: m.at }, ctx, results);
    } catch (err) {
      results.push({ igsid: m.from, outcome: 'failed', reason: describe(err) });
    }
    cur = m.at === cur.t ? { t: cur.t, ids: [...cur.ids, m.mid] } : { t: m.at, ids: [m.mid] };
  }
  return { cursor: cur, results, changed: fresh.length > 0 || cur !== cursor };
}

async function handleMessaging(event, ctx, results) {
  const { store, config, now } = ctx;
  const igsid = event.sender?.id;
  if (!igsid || igsid === config.igUserId) return; // our own outgoing messages
  if (event.message?.is_echo) return;

  const payload = event.postback?.payload ?? event.message?.quick_reply?.payload ?? null;
  if (payload?.startsWith(POSTBACK_PREFIX)) {
    const id = payload.slice(POSTBACK_PREFIX.length);
    const a = config.automations.find((x) => x.id === id && x.enabled);
    if (!a) {
      results.push({ igsid, outcome: 'skipped', reason: `Button for unknown/paused automation ${id}` });
      return;
    }
    await store.logEvent({ automationId: a.id, igsid, kind: 'button', status: 'ok', detail: 'webhook', now: now() });
    results.push({ igsid, outcome: await deliverLink(ctx, igsid, a), reason: a.id });
    return;
  }

  const text = event.message?.text;
  if (!text) return;

  // A tapped button read from the inbox (no webhook) arrives as plain text: the button's title.
  const tapped = await tappedButton(ctx, igsid, text);
  if (tapped) {
    // The same tap may also have come in as a webhook postback: handle it once.
    if (event.polled && (await store.hasEventSince(igsid, 'button', 'webhook', (event.at ?? now()) - 10_000))) return;
    await store.logEvent({ automationId: tapped.id, igsid, kind: 'button', status: 'ok', now: now() });
    results.push({ igsid, outcome: await deliverLink(ctx, igsid, tapped), reason: tapped.id });
    return;
  }

  const contact = await store.getContact(igsid);
  if (contact?.pending && now() - (contact.pending_at ?? 0) < DAY) {
    const outcome = await handleEmailReply(ctx, igsid, contact, text);
    if (outcome) {
      results.push({ igsid, outcome, reason: String(contact.pending).split('#')[0] });
      return;
    }
  }

  const a = pickDmAutomation(config.automations, text);
  if (!a) {
    await store.touchContact({ igsid, now: now() });
    return;
  }
  await store.logEvent({ automationId: a.id, igsid, kind: 'dm_keyword', status: 'ok', now: now() });
  await store.touchContact({ igsid, now: now() });
  const outcome = a.step.type === 'email' ? await askEmail(ctx, igsid, a) : await deliverLink(ctx, igsid, a);
  results.push({ igsid, outcome, reason: a.id });
}

// Handles one webhook payload. Returns one result per handled item for logging.
export async function processWebhook(payload, deps) {
  const { store, meta, config, now = () => Date.now(), random = Math.random } = deps;
  const ctx = { store, meta, config, now };
  const results = [];
  if (payload?.object !== 'instagram') return results;

  for (const entry of payload.entry ?? []) {
    for (const event of entry.messaging ?? []) {
      try {
        await handleMessaging(event, ctx, results);
      } catch (err) {
        results.push({ igsid: event.sender?.id, outcome: 'failed', reason: describe(err) });
      }
    }

    for (const change of entry.changes ?? []) {
      if (change.field !== 'comments') continue;
      const v = change.value ?? {};
      const commentId = v.id;
      const fromId = v.from?.id;
      const mediaId = v.media?.id ?? null;
      const text = v.text ?? '';
      const log = (outcome, reason) => results.push({ commentId, outcome, reason });

      if (!commentId) { log('skipped', 'No comment id'); continue; }
      if (fromId && fromId === config.igUserId) { log('skipped', 'Own comment'); continue; }

      const automation = await resolveAutomation(ctx, { mediaId, text });
      if (!automation) { log('skipped', 'No matching automation'); continue; }

      // entry.time is seconds in Meta payloads; fall back to now if absent.
      const commentAt = entry.time ? entry.time * 1000 : now();
      if (commentAt < automation.activeSince) { log('skipped', 'Comment is older than the automation'); continue; }
      if (now() - commentAt > PRIVATE_REPLY_WINDOW - EXPIRY_MARGIN) { log('skipped', 'Comment too old for a private reply'); continue; }

      const alreadySent = automation.oncePerUser && fromId ? await store.hasSentTo(automation.id, fromId) : false;
      const claimed = await store.claimComment({
        commentId,
        automationId: automation.id,
        mediaId,
        fromId: fromId ?? null,
        fromUsername: v.from?.username ?? null,
        commentAt,
        now: now(),
      });
      if (!claimed) { log('skipped', 'Already handled (duplicate webhook)'); continue; }
      if (alreadySent) {
        await store.update(commentId, { status: 'skipped', public_status: 'off', detail: 'Orang ini sudah pernah dikirimi (sekali per orang)', updated_at: now() });
        log('skipped', 'Once per user');
        continue;
      }

      // Public reply is best-effort: its failure must not block the DM.
      if (automation.publicReply) {
        const line = automation.replyLines[Math.floor(random() * automation.replyLines.length)];
        try {
          await meta.publicReply(commentId, line);
          await store.update(commentId, { public_status: meta.dryRun ? 'dry_run' : 'sent' });
        } catch (err) {
          await store.update(commentId, { public_status: 'failed', detail: `Public reply: ${describe(err)}` });
        }
      } else {
        await store.update(commentId, { public_status: 'off' });
      }

      const outcome = await sendPrivate(ctx, commentId, automation, fromId);
      log(outcome, automation.id);
    }
  }
  return results;
}

// Cron: retry queued private replies that are still inside the 7-day window.
// Batch is small because a Workers free-plan invocation may make only 50 outbound requests.
export async function retryQueued(deps, batch = 20) {
  const { store, config, now = () => Date.now() } = deps;
  const ctx = { ...deps, now };
  const results = [];
  for (const row of await store.listQueued(batch)) {
    const automation = config.automations.find((a) => a.id === row.automation_id);
    if (!automation) {
      await store.update(row.comment_id, { status: 'failed', detail: 'Automation was removed', updated_at: now() });
      results.push({ commentId: row.comment_id, outcome: 'failed' });
      continue;
    }
    if (now() - row.comment_at > PRIVATE_REPLY_WINDOW - EXPIRY_MARGIN) {
      await store.update(row.comment_id, { status: 'failed', detail: '7-day private reply window expired', updated_at: now() });
      results.push({ commentId: row.comment_id, outcome: 'expired' });
      continue;
    }
    const outcome = await sendPrivate(ctx, row.comment_id, automation, row.from_id);
    results.push({ commentId: row.comment_id, outcome });
    if (outcome === 'queued') break; // still limited; try again next run
  }
  return results;
}

// Rewind: queue matching comments from the last 7 days that arrived before the automation existed.
// Nothing is sent here; the cron sends the queue (respecting the hourly limit). No public replies.
export async function rewind(deps, automation, { maxPosts = 10, maxComments = 200 } = {}) {
  const { store, meta, config, now = () => Date.now() } = deps;
  let mediaIds = automation.mediaIds;
  if (automation.postMode === 'any') mediaIds = (await meta.listMedia(maxPosts)).map((m) => m.id);
  const summary = { posts: 0, checked: 0, queued: 0, skipped: 0 };
  for (const mediaId of mediaIds.slice(0, maxPosts)) {
    summary.posts++;
    for (const c of await meta.listComments(mediaId)) {
      if (summary.checked >= maxComments) return summary;
      summary.checked++;
      const commentAt = Date.parse(c.timestamp);
      const fromId = c.from?.id ?? null;
      const ok =
        c.id &&
        fromId !== config.igUserId &&
        commentAt &&
        now() - commentAt < PRIVATE_REPLY_WINDOW - EXPIRY_MARGIN &&
        keywordOk(automation, c.text ?? '') &&
        !(automation.oncePerUser && fromId && (await store.hasSentTo(automation.id, fromId)));
      if (!ok) { summary.skipped++; continue; }
      const claimed = await store.claimComment({
        commentId: c.id, automationId: automation.id, mediaId, fromId,
        fromUsername: c.from?.username ?? c.username ?? null, commentAt, now: now(),
      });
      if (!claimed) { summary.skipped++; continue; }
      await store.update(c.id, { status: 'queued', public_status: 'off', detail: 'Rewind', updated_at: now() });
      summary.queued++;
    }
  }
  return summary;
}

// Cron, once a day: remember the follower count so the dashboard can show growth.
export async function recordFollowersDaily({ store, meta, now = () => Date.now() }) {
  const day = new Date(now()).toISOString().slice(0, 10);
  if ((await store.getSetting('followers_day')) === day) return null;
  const p = await meta.getProfile();
  if (typeof p.followers_count !== 'number') return null;
  await store.recordFollowers(day, p.followers_count);
  await store.setSetting('followers_day', day);
  return p.followers_count;
}
