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

