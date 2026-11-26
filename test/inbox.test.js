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

