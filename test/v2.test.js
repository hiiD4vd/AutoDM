// v2: button opening message, postback -> follow-gate -> link, DM keywords, dashboard, click tracking.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processWebhook } from '../src/handler.js';
import { createD1Store, createMemoryStore } from '../src/store.js';
import { normalizeAutomation } from '../src/config.js';
import { MetaError, msg } from '../src/meta.js';
import worker from '../src/worker.js';
import { createFakeD1, commentPayload, signedRequest } from './helpers.js';

const base = {
  id: 'ebook',
  keywords: ['ebook'],
  replyLines: ['Cek DM ✨'],
  dmText: 'Ini ebooknya',
  link: 'https://promptedsite.com/ebook',
  activeSince: '2020-01-01T00:00:00Z',
};
const auto = (extra = {}) => normalizeAutomation({ ...base, ...extra });

function fakeMeta({ follows = true, refuseTemplates = false, failUser = false } = {}) {
  const calls = [];
  const isTemplate = (m) => typeof m === 'object' && m.attachment;
  return {
    calls,
    dryRun: false,
    async publicReply(id, m) { calls.push(['public', id, m]); },
    async privateReply(id, m) {
      if (refuseTemplates && isTemplate(m)) throw new MetaError('Meta API 400', 400, '{"error":{"code":100}}');
      calls.push(['private', id, m]);
    },
    async sendMessage(id, m) {
      if (refuseTemplates && isTemplate(m)) throw new MetaError('Meta API 400', 400, '{"error":{"code":100}}');
      calls.push(['send', id, m]);
    },
    async getUser() {
      if (failUser) throw new MetaError('Meta API 400', 400, 'nope');
      return { username: 'fan', is_user_follow_business: follows };
    },
  };
}

const deps = (meta, automations, store = createMemoryStore()) => ({
  store,
  meta,
  config: { igUserId: 'me', hourlyLimit: 750, baseUrl: 'https://bot.test', automations },
});

const postback = (payload, sender = 'u1') => ({
  object: 'instagram',
  entry: [{ id: 'me', time: 1, messaging: [{ sender: { id: sender }, recipient: { id: 'me' }, timestamp: 1, postback: { title: 'x', payload } }] }],
});
const dm = (text, sender = 'u1', extra = {}) => ({
  object: 'instagram',
  entry: [{ id: 'me', time: 1, messaging: [{ sender: { id: sender }, recipient: { id: 'me' }, timestamp: 1, message: { mid: 'm1', text, ...extra } }] }],
});

test('without button: private reply is the DM text with a tracked link button', async () => {
  const meta = fakeMeta();
  await processWebhook(commentPayload({ text: 'mau ebook dong' }), deps(meta, [auto()]));
  assert.deepEqual(meta.calls[1], ['private', 'c1', msg.buttons('Ini ebooknya', [{ type: 'web_url', title: auto().links?.[0]?.title ?? 'Buka link', url: 'https://bot.test/go/ebook?u=u1' }])]);
});

test('without button: Meta refuses buttons -> text + tracked link', async () => {
  const meta = fakeMeta({ refuseTemplates: true });
  await processWebhook(commentPayload({ text: 'mau ebook dong' }), deps(meta, [auto()]));
  assert.deepEqual(meta.calls.at(-1), ['private', 'c1', 'Ini ebooknya\nhttps://bot.test/go/ebook?u=u1']);
});

test('with button: private reply is an opening message with a postback button', async () => {
  const meta = fakeMeta();
  await processWebhook(commentPayload({ text: 'ebook' }), deps(meta, [auto({ button: { enabled: true, label: 'Kirim' } })]));
  const m = meta.calls[1][2];
  assert.equal(m.attachment.payload.template_type, 'button');
  assert.deepEqual(m.attachment.payload.buttons[0], { type: 'postback', title: 'Kirim', payload: 'go:ebook' });
});

test('button refused by Meta: falls back to text + link and still counts as sent', async () => {
  const meta = fakeMeta({ refuseTemplates: true });
  const store = createMemoryStore();
  const res = await processWebhook(commentPayload({ text: 'ebook' }), deps(meta, [auto({ button: { enabled: true } })], store));
  assert.equal(res[0].outcome, 'sent');
  assert.match(meta.calls[1][2], /Ini ebooknya/);
  assert.match(store.rows.get('c1').detail, /Button refused/);
});

test('button tap sends the link as a link button and logs events', async () => {
  const meta = fakeMeta();
  const store = createMemoryStore();
  const res = await processWebhook(postback('go:ebook'), deps(meta, [auto({ button: { enabled: true } })], store));
  assert.deepEqual(res, [{ igsid: 'u1', outcome: 'link', reason: 'ebook' }]);
  const btn = meta.calls[0][2].attachment.payload.buttons[0];
  assert.deepEqual(btn, { type: 'web_url', title: 'Buka link', url: 'https://bot.test/go/ebook?u=u1' });
  assert.deepEqual(store.events.map((e) => e.kind), ['button', 'link']);
  assert.ok(store.contacts.has('u1'));
});

test('follow-gate: not following -> asked to follow, following -> link', async () => {
  const a = auto({ button: { enabled: true }, followGate: { enabled: true, label: 'Sudah follow' } });
  const m1 = fakeMeta({ follows: false });
  const r1 = await processWebhook(postback('go:ebook'), deps(m1, [a]));
  assert.equal(r1[0].outcome, 'follow_gate');
  const fb = m1.calls[0][2].attachment.payload.buttons;
  assert.equal(fb[0].type, 'web_url');
  assert.equal(fb[1].payload, 'go:ebook');
  const m2 = fakeMeta({ follows: true });
  const r2 = await processWebhook(postback('go:ebook'), deps(m2, [a]));
  assert.equal(r2[0].outcome, 'link');
});

test('follow check failing does not block the link', async () => {
  const a = auto({ button: { enabled: true }, followGate: { enabled: true } });
  const r = await processWebhook(postback('go:ebook'), deps(fakeMeta({ failUser: true }), [a]));
  assert.equal(r[0].outcome, 'link');
});

test('DM keyword triggers only when dmTrigger is on; echoes and own messages are ignored', async () => {
  const meta = fakeMeta();
  assert.deepEqual(await processWebhook(dm('ebook pls'), deps(meta, [auto()])), []);
  const on = [auto({ dmTrigger: true })];
  assert.equal((await processWebhook(dm('ebook pls'), deps(meta, on)))[0].outcome, 'link');
  assert.deepEqual(await processWebhook(dm('ebook', 'u1', { is_echo: true }), deps(meta, on)), []);
  assert.deepEqual(await processWebhook(dm('ebook', 'me'), deps(meta, on)), []);
});

test('DM trigger with no keywords is rejected, and never matches every DM', async () => {
  assert.throws(() => auto({ keywords: [], dmTrigger: true }), /pemicu DM/);
  const loose = { ...auto({ dmTrigger: true }), keywordMode: 'any', keywords: [] };
  assert.deepEqual(await processWebhook(dm('halo'), deps(fakeMeta(), [loose])), []);
});

test('disabled automation button tap is skipped', async () => {
  const r = await processWebhook(postback('go:ebook'), deps(fakeMeta(), [auto({ enabled: false })]));
  assert.equal(r[0].outcome, 'skipped');
});

test('old v2 shapes are upgraded to step types', () => {
  assert.equal(auto({ followGate: { enabled: true } }).step.type, 'follow');
  assert.equal(auto({ button: { enabled: true } }).step.type, 'opening');
  assert.equal(auto().step.type, 'none');
  assert.equal(auto({ enabled: false }).status, 'paused');
});

// ---------- worker: dashboard + click tracking ----------

const ORIGIN = 'https://bot.example.workers.dev';
function env(extra = {}) {
  return {
    DB: createFakeD1(),
    DMS_DRY_RUN: '1',
    IG_USER_ID: 'me',
    IG_APP_SECRET: 'app-secret',
    ADMIN_PASSWORD: 'correct horse',
    IG_ACCESS_TOKEN: 'x',
    AUTOMATIONS: JSON.stringify([base]),
    ...extra,
  };
}
const ctx = () => {
  const pending = [];
  return { pending, waitUntil: (p) => pending.push(p) };
};
const form = (path, data, cookie) =>
  new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams(data).toString(),
  });

async function login(e) {
  const r = await worker.fetch(form('/admin/login', { password: 'correct horse' }), e, ctx());
  assert.equal(r.status, 303);
  return r.headers.get('set-cookie').split(';')[0];
}

test('dashboard requires login; wrong password is refused', async () => {
  const e = env();
  const r = await worker.fetch(new Request(`${ORIGIN}/admin`), e, ctx());
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/admin/login');
  const bad = await worker.fetch(form('/admin/login', { password: 'nope' }), e, ctx());
  assert.equal(bad.status, 401);
  const forged = await worker.fetch(new Request(`${ORIGIN}/admin`, { headers: { Cookie: 'igbot_admin=99999999999999.abc' } }), e, ctx());
  assert.equal(forged.status, 303);
});

test('dashboard is off without ADMIN_PASSWORD', async () => {
  const r = await worker.fetch(new Request(`${ORIGIN}/admin`), env({ ADMIN_PASSWORD: '' }), ctx());
  assert.equal(r.status, 503);
});

test('cross-site POST is rejected', async () => {
  const e = env();
  const cookie = await login(e);
  const r = await worker.fetch(
    new Request(`${ORIGIN}/admin/live`, { method: 'POST', headers: { Origin: 'https://evil.test', Cookie: cookie }, body: 'live=1' }),
    e,
    ctx(),
  );
  assert.equal(r.status, 403);
});

test('logged in: overview shows the seeded automation; live switch is stored', async () => {
  const e = env();
  const cookie = await login(e);
  const home = await worker.fetch(new Request(`${ORIGIN}/admin`, { headers: { Cookie: cookie } }), e, ctx());
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Mode uji/);
  await worker.fetch(form('/admin/live', { live: '1' }, cookie), e, ctx());
  const row = e.DB.raw.prepare(`SELECT value FROM settings WHERE key='live'`).get();
  assert.equal(row.value, '1');
});

test('create automation from the form, then a comment uses it (live)', async () => {
  const e = env({ IG_ACCESS_TOKEN: 't' });
  const cookie = await login(e);
  const r = await worker.fetch(
    form('/admin/automations/save', {
      name: 'Template gratis', enabled: '1', keywords: 'template, mau', commentTrigger: '1', mediaId: '',
      publicReply: '1', replyLines: 'Cek DM ya', dmText: 'Ini templatenya', link: 'https://promptedsite.com/t', linkLabel: 'Buka',
    }, cookie),
    e,
    ctx(),
  );
  assert.equal(r.status, 303);
  const rows = e.DB.raw.prepare('SELECT data FROM automations').all().map((x) => JSON.parse(x.data));
  const created = rows.find((a) => a.name === 'Template gratis');
  assert.ok(created);
  assert.deepEqual(created.keywords, ['template', 'mau']);

  const bad = await worker.fetch(form('/admin/automations/save', { name: 'x', intent: 'live', dmText: '', link: 'http://no' }, cookie), e, ctx());
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /class="err-box"/);
});

test('/go/<id> logs a click and redirects to the real link', async () => {
  const e = env();
  const c = ctx();
  await worker.fetch(new Request(`${ORIGIN}/admin/login`), e, ctx()); // seeds automations
  const r = await worker.fetch(new Request(`${ORIGIN}/go/ebook?u=12345`), e, c);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://promptedsite.com/ebook');
  await Promise.all(c.pending);
  const ev = e.DB.raw.prepare(`SELECT kind, igsid FROM events`).get();
  assert.deepEqual({ ...ev }, { kind: 'click', igsid: '12345' });
});

test('signed messaging webhook (button tap) in dry run records a dry_run link event', async () => {
  const e = env();
  const c = ctx();
  const res = await worker.fetch(await signedRequest(`${ORIGIN}/api/dms/webhook`, postback('go:ebook'), 'app-secret'), e, c);
  assert.equal(res.status, 200);
  await Promise.all(c.pending);
  const kinds = e.DB.raw.prepare(`SELECT kind, status FROM events ORDER BY id`).all().map((x) => `${x.kind}:${x.status}`);
  assert.deepEqual(kinds, ['button:ok', 'link:dry_run']);
});

test('D1 store stats aggregate comments and events per automation', async () => {
  const store = createD1Store(createFakeD1());
  await store.claimComment({ commentId: 'c', automationId: 'a', mediaId: null, fromId: 'u', fromUsername: null, commentAt: 1, now: 10 });
  await store.update('c', { status: 'sent', sent_at: 10 });
  await store.logEvent({ automationId: 'a', igsid: 'u', kind: 'click', status: 'ok', now: 10 });
  const s = await store.statsByAutomation(0);
  assert.equal(s.a.sent, 1);
  assert.equal(s.a.click, 1);
});

test('ask step: follow request + DM text in one private reply, with link and Follow buttons', async () => {
  const meta = fakeMeta();
  const a = auto({ step: { type: 'ask', text: 'Tolong follow ya 🙏' } });
  await processWebhook(commentPayload({ text: 'mau ebook dong' }), deps(meta, [a]));
  const [kind, id, m] = meta.calls[1];
  assert.equal(kind, 'private');
  assert.equal(id, 'c1');
  assert.equal(m.attachment.payload.text, 'Tolong follow ya 🙏\n\nIni ebooknya');
  assert.deepEqual(m.attachment.payload.buttons.map((b) => [b.type, b.title, b.url]), [
    ['web_url', a.links[0].title, 'https://bot.test/go/ebook?u=u1'],
    ['web_url', 'Follow @promptedsite', 'https://instagram.com/promptedsite'],
  ]);
});

test('ask step: Meta refuses buttons -> follow request + text + tracked link', async () => {
  const meta = fakeMeta({ refuseTemplates: true });
  await processWebhook(commentPayload({ text: 'mau ebook dong' }), deps(meta, [auto({ step: { type: 'ask', text: 'Tolong follow ya 🙏' } })]));
  assert.deepEqual(meta.calls.at(-1), ['private', 'c1', 'Tolong follow ya 🙏\n\nIni ebooknya\nhttps://bot.test/go/ebook?u=u1']);
});

test('ask step: message over 640 characters is sent as text (button template limit)', async () => {
  const meta = fakeMeta();
  await processWebhook(commentPayload({ text: 'mau ebook dong' }), deps(meta, [auto({ step: { type: 'ask', text: 'x'.repeat(650) } })]));
  assert.equal(typeof meta.calls[1][2], 'string');
  assert.ok(meta.calls[1][2].endsWith('Ini ebooknya\nhttps://bot.test/go/ebook?u=u1'));
});
