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

