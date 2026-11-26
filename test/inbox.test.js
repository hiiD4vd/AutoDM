// Follow gate without messaging webhooks: button taps are read from the inbox.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processWebhook, pollInbox } from '../src/handler.js';
import { createD1Store, createMemoryStore } from '../src/store.js';
import { normalizeAutomation } from '../src/config.js';
import { pollInboxLoop } from '../src/worker.js';
import { createFakeD1, commentPayload } from './helpers.js';

const NOW = Date.parse('2026-12-14T05:00:00Z');
const auto = (step = {}) =>
  normalizeAutomation({
    id: 'ebook', keywords: ['ebook'], replyLines: ['Cek DM'], dmText: 'Ini ebooknya', link: 'https://promptedsite.com/ebook',
    activeSince: '2020-01-01T00:00:00Z', step: { type: 'follow', text: 'Follow dulu ya', buttonLabel: 'Following', ...step },
  });

function fakeMeta({ follows = true, inbox = [] } = {}) {
  const m = {
    calls: [], dryRun: false, inbox, follows,
    async publicReply() {},
    async privateReply(id, x) { m.calls.push(['private', id, x]); },
    async sendMessage(id, x) { m.calls.push(['send', id, x]); },
    async getUser() { return { username: 'fan', is_user_follow_business: m.follows }; },
    async listInbox() { return m.inbox; },
  };
  return m;
}
const deps = (meta, automations, store = createMemoryStore(), now = () => NOW) => ({
  store, meta, now, config: { igUserId: 'me', hourlyLimit: 750, baseUrl: 'https://bot.test', automations },
});
const tap = (text = 'Following', ago = 5000, mid = 'mid1', from = 'u1') => ({ mid, from, at: NOW - ago, text });
const comment = (d) => processWebhook(commentPayload({ text: 'mau ebook', timeSec: NOW / 1000 }), d);

for (const [name, makeStore] of [['memory', createMemoryStore], ['d1', () => createD1Store(createFakeD1())]]) {
  test(`${name}: comment -> follow message; tap read from inbox -> follows -> link`, async () => {
    const meta = fakeMeta();
    const d = deps(meta, [auto()], makeStore());
    await comment(d);
    const first = meta.calls.at(-1)[2].attachment.payload;
    assert.equal(first.text, 'Follow dulu ya');
    assert.deepEqual(first.buttons.map((b) => b.title), ['Lihat profil', 'Following']);

    meta.inbox = [tap()];
    const r = await pollInbox(d, null);
    assert.deepEqual(r.results, [{ igsid: 'u1', outcome: 'link', reason: 'ebook' }]);
    assert.equal(meta.calls.at(-1)[0], 'send');
    assert.equal(meta.calls.at(-1)[2].attachment.payload.text, 'Ini ebooknya');

    // The same message is not handled twice on the next poll.
    const n = meta.calls.length;
    const r2 = await pollInbox(d, r.cursor);
    assert.deepEqual(r2.results, []);
    assert.equal(meta.calls.length, n);
  });

  test(`${name}: tap while not following -> asked again, then link after following`, async () => {
    const meta = fakeMeta({ follows: false });
    const d = deps(meta, [auto({ retryText: 'Belum follow nih' })], makeStore());
    await comment(d);
    meta.inbox = [tap()];
    const r = await pollInbox(d, null);
    assert.equal(r.results[0].outcome, 'follow_gate');
    const again = meta.calls.at(-1)[2].attachment.payload;
    assert.equal(again.text, 'Belum follow nih');
    assert.equal(again.buttons.at(-1).title, 'Following');

    meta.follows = true;
    meta.inbox = [tap('Following', 1000, 'mid2'), tap()];
    const r2 = await pollInbox(d, r.cursor);
    assert.deepEqual(r2.results, [{ igsid: 'u1', outcome: 'link', reason: 'ebook' }]);
  });
}

test('typed "done" counts as the tap; other text and strangers are ignored', async () => {
  const meta = fakeMeta();
  const d = deps(meta, [auto()]);
  await comment(d);
  const n = meta.calls.length;
  meta.inbox = [tap('halo kak', 9000, 'a'), tap('Following', 8000, 'b', 'stranger'), tap('Done!', 5000, 'c')];
  const r = await pollInbox(d, null);
  assert.deepEqual(r.results, [{ igsid: 'u1', outcome: 'link', reason: 'ebook' }]);
  assert.equal(meta.calls.length, n + 1);
});

test('old messages are never replayed; a tap already handled by webhook is skipped', async () => {
  const meta = fakeMeta();
  const d = deps(meta, [auto()]);
  await comment(d);
  const n = meta.calls.length;
  meta.inbox = [tap('Following', 10 * 60 * 1000)];
  assert.deepEqual((await pollInbox(d, null)).results, []);
  await d.store.logEvent({ automationId: 'ebook', igsid: 'u1', kind: 'button', status: 'ok', detail: 'webhook', now: NOW - 3000 });
  meta.inbox = [tap('Following', 4000, 'x')];
  assert.deepEqual((await pollInbox(d, null)).results, []);
  assert.equal(meta.calls.length, n);
});

test('pollInboxLoop saves the cursor between runs', async () => {
  const meta = fakeMeta();
  const store = createMemoryStore();
  const settings = new Map();
  store.getSetting = async (k) => settings.get(k) ?? null;
  store.setSetting = async (k, v) => settings.set(k, v);
  const d = deps(meta, [auto()], store);
  await comment(d);
  meta.inbox = [tap()];
  await pollInboxLoop(d, 2, 0, async () => {});
  assert.equal(meta.calls.filter((c) => c[0] === 'send').length, 1);
  assert.deepEqual(JSON.parse(settings.get('inbox_cursor')), { t: NOW - 5000, ids: ['mid1'] });
  await pollInboxLoop(d, 1, 0, async () => {});
  assert.equal(meta.calls.filter((c) => c[0] === 'send').length, 1);
});

test('new automation starts from the PromptedSite house template; ?template=blank is empty', async () => {
  const { handleAdmin } = await import('../src/admin.js');
  const { makeSessionCookie } = await import('../src/auth.js');
  const env = { ADMIN_PASSWORD: 'pw', IG_APP_SECRET: 's' };
  const store = createD1Store(createFakeD1());
  const d = { store, meta: { async listMedia() { return []; }, async getProfile() { return {}; } }, live: false };
  const cookie = (await makeSessionCookie('s')).split(';')[0];
  const get = async (q) => (await handleAdmin(new Request(`https://bot.test/admin/automations/new${q}`, { headers: { Cookie: cookie } }), env, d)).text();
  const html = await get('');
  assert.match(html, /I&#39;m an intern at Prompted Site|I'm an intern at Prompted Site/);
  assert.match(html, /value="Following"/);
  assert.match(html, /\[NAMA TEMPLATE\]/);
  assert.match(html, /Thanks! Please see DMs\./);
  assert.doesNotMatch(await get('?template=blank'), /intern at Prompted Site/);
});
