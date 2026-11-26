import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processWebhook, retryQueued, HOUR } from '../src/handler.js';
import { createD1Store, createMemoryStore } from '../src/store.js';
import { parseAutomations } from '../src/config.js';
import { MetaError, msg } from '../src/meta.js';
import { createFakeD1, commentPayload } from './helpers.js';

const automations = parseAutomations([
  {
    id: 'guide',
    keywords: ['guide'],
    replyLines: ['Sent you a DM 📩'],
    dmText: 'Here you go 👇',
    link: 'https://example.com/guide',
    activeSince: '2020-01-01T00:00:00Z',
  },
]);

function fakeMeta({ failPublic, failPrivate } = {}) {
  const calls = [];
  return {
    calls,
    async publicReply(id, msg) {
      calls.push(['public', id, msg]);
      if (failPublic) throw failPublic;
    },
    async privateReply(id, text) {
      calls.push(['private', id, text]);
      if (failPrivate) throw failPrivate;
    },
  };
}

// Run every behaviour test against both store implementations.
for (const [name, makeStore] of [
  ['memory', () => createMemoryStore()],
  ['d1(sqlite)', () => createD1Store(createFakeD1())],
]) {
  const deps = (meta, extra = {}) => ({
    store: extra.store ?? makeStore(),
    meta,
    config: { igUserId: 'me', hourlyLimit: extra.hourlyLimit ?? 750, automations: extra.automations ?? automations },
    now: extra.now,
  });

  test(`[${name}] keyword comment gets a public reply and one private reply with the link`, async () => {
    const meta = fakeMeta();
    const res = await processWebhook(commentPayload(), deps(meta));
    assert.deepEqual(res, [{ commentId: 'c1', outcome: 'sent', reason: 'guide' }]);
    assert.deepEqual(meta.calls, [
      ['public', 'c1', 'Sent you a DM 📩'],
      ['private', 'c1', msg.buttons('Here you go 👇', [{ type: 'web_url', title: 'Buka link', url: 'https://example.com/guide' }])],
    ]);
  });

  test(`[${name}] duplicate webhook for the same comment sends nothing the second time`, async () => {
    const meta = fakeMeta();
    const d = deps(meta);
    await processWebhook(commentPayload(), d);
    const second = await processWebhook(commentPayload(), d);
    assert.equal(second[0].outcome, 'skipped');
    assert.match(second[0].reason, /duplicate/);
    assert.equal(meta.calls.filter((c) => c[0] === 'private').length, 1);
  });

  test(`[${name}] own comments, non-matching comments and old comments are ignored`, async () => {
    const meta = fakeMeta();
    const d = deps(meta, {
      automations: [{ ...automations[0], activeSince: Date.now() - HOUR }],
    });
    const own = await processWebhook(commentPayload({ fromId: 'me' }), d);
    const nomatch = await processWebhook(commentPayload({ id: 'c2', text: 'nice reel' }), d);
    const old = await processWebhook(commentPayload({ id: 'c3', timeSec: Math.floor((Date.now() - 2 * HOUR) / 1000) }), d);
    assert.equal(own[0].reason, 'Own comment');
    assert.equal(nomatch[0].reason, 'No matching automation');
    assert.match(old[0].reason, /older than the automation/);
    assert.equal(meta.calls.length, 0);
  });

  test(`[${name}] comments older than the 7-day window are skipped`, async () => {
    const meta = fakeMeta();
    const res = await processWebhook(
      commentPayload({ timeSec: Math.floor((Date.now() - 8 * 24 * HOUR) / 1000) }),
      deps(meta),
    );
    assert.match(res[0].reason, /too old/);
    assert.equal(meta.calls.length, 0);
  });

  test(`[${name}] a failed public reply does not block the DM`, async () => {
    const meta = fakeMeta({ failPublic: new MetaError('boom', 500, '') });
    const res = await processWebhook(commentPayload(), deps(meta));
    assert.equal(res[0].outcome, 'sent');
  });

  test(`[${name}] a non-rate-limit Meta error marks the comment failed (no retry)`, async () => {
    const meta = fakeMeta({ failPrivate: new MetaError('Meta API 400', 400, '{"error":{"code":100}}') });
    const d = deps(meta);
    const res = await processWebhook(commentPayload(), d);
    assert.equal(res[0].outcome, 'failed');
    assert.deepEqual(await retryQueued(d), []);
  });

  test(`[${name}] over the hourly limit: queued, then sent by the cron retry`, async () => {
    const meta = fakeMeta();
    const store = makeStore();
    const d = deps(meta, { store, hourlyLimit: 1 });
    await processWebhook(commentPayload({ id: 'a' }), d);
    const res = await processWebhook(commentPayload({ id: 'b' }), d);
    assert.equal(res[0].outcome, 'queued');
    assert.equal(meta.calls.filter((c) => c[0] === 'private').length, 1);

    // Still limited within the same hour: stays queued.
    assert.deepEqual(await retryQueued(d), [{ commentId: 'b', outcome: 'queued' }]);

    // An hour later the window has room again.
    const later = deps(meta, { store, hourlyLimit: 1, now: () => Date.now() + HOUR + 1000 });
    assert.deepEqual(await retryQueued(later), [{ commentId: 'b', outcome: 'sent' }]);
    assert.equal(meta.calls.filter((c) => c[0] === 'private').length, 2);
  });

  test(`[${name}] Meta rate-limit error (HTTP 429) queues instead of dropping`, async () => {
    const meta = fakeMeta({ failPrivate: new MetaError('Meta API 429', 429, '') });
    const res = await processWebhook(commentPayload(), deps(meta));
    assert.equal(res[0].outcome, 'queued');
  });

  test(`[${name}] queued comments past the 7-day window expire instead of sending`, async () => {
    const meta = fakeMeta();
    const store = makeStore();
    await processWebhook(commentPayload({ id: 'x' }), deps(meta, { store, hourlyLimit: 0 }));
    const res = await retryQueued(deps(meta, { store, now: () => Date.now() + 7 * 24 * HOUR }));
    assert.deepEqual(res, [{ commentId: 'x', outcome: 'expired' }]);
    assert.equal(meta.calls.filter((c) => c[0] === 'private').length, 0);
  });
}

test('public reply can be switched off', async () => {
  const meta = fakeMeta();
  await processWebhook(commentPayload(), {
    store: createMemoryStore(),
    meta,
    config: { igUserId: 'me', hourlyLimit: 750, automations: [{ ...automations[0], publicReply: false }] },
  });
  assert.deepEqual(meta.calls.map((c) => c[0]), ['private']);
});

test('automation bound to one post ignores other posts', async () => {
  const meta = fakeMeta();
  const res = await processWebhook(commentPayload({ mediaId: 'other' }), {
    store: createMemoryStore(),
    meta,
    config: { igUserId: 'me', hourlyLimit: 750, automations: [{ ...automations[0], postMode: 'specific', mediaIds: ['m1'] }] },
  });
  assert.equal(res[0].reason, 'No matching automation');
});
