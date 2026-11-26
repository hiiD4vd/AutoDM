import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifySignature, hmacHex } from '../src/signature.js';
import { matchesKeyword } from '../src/keywords.js';
import { parseAutomations } from '../src/config.js';

test('signature: accepts a valid signature, rejects tampered, missing or wrong-secret', async () => {
  const body = '{"a":1}';
  const sig = `sha256=${await hmacHex('secret', body)}`;
  assert.equal(await verifySignature('secret', body, sig), true);
  assert.equal(await verifySignature('secret', '{"a":2}', sig), false);
  assert.equal(await verifySignature('other', body, sig), false);
  assert.equal(await verifySignature('secret', body, null), false);
  assert.equal(await verifySignature('', body, sig), false);
  assert.equal(await verifySignature('secret', body, 'sha1=abc'), false);
});

test('keywords: whole word, case-insensitive, anywhere in the comment', () => {
  assert.equal(matchesKeyword('send me the GUIDE please', ['guide']), true);
  assert.equal(matchesKeyword('Guide!', ['guide']), true);
  assert.equal(matchesKeyword('guide🔥', ['guide']), true);
  assert.equal(matchesKeyword('guidebook', ['guide']), false);
  assert.equal(matchesKeyword('misguided', ['guide']), false);
  assert.equal(matchesKeyword('', ['guide']), false);
});

test('keywords: phrases, empty list, special characters', () => {
  assert.equal(matchesKeyword('i want the free   guide', ['free guide']), true);
  assert.equal(matchesKeyword('free stuff guide', ['free guide']), false);
  assert.equal(matchesKeyword('anything at all', []), true);
  assert.equal(matchesKeyword('price c++ now', ['c++']), true);
});

test('config: valid automation is normalised', () => {
  const [a] = parseAutomations(
    JSON.stringify([{ id: 'g', keywords: ['guide'], dmText: 'Hi', link: 'https://x.com/a', activeSince: '2026-12-01T00:00:00Z' }]),
  );
  assert.equal(a.enabled, true);
  assert.equal(a.postMode, 'any');
  assert.deepEqual(a.mediaIds, []);
  assert.equal(a.status, 'live');
  assert.equal(a.publicReply, true);
  assert.equal(a.replyLines.length, 1);
  assert.equal(a.activeSince, Date.parse('2026-12-01T00:00:00Z'));
});

test('config: rejects bad input with a clear message', () => {
  const base = { id: 'g', dmText: 'Hi', link: 'https://x.com', activeSince: '2026-12-01T00:00:00Z' };
  assert.throws(() => parseAutomations('nope'), /not valid JSON/);
  assert.throws(() => parseAutomations('{}'), /must be a JSON array/);
  assert.throws(() => parseAutomations([{ ...base, link: 'http://x.com' }]), /https/);
  assert.throws(() => parseAutomations([{ ...base, link: 'x' }]), /URL lengkap/);
  assert.throws(() => parseAutomations([{ ...base, activeSince: 'soon' }]), /ISO/);
  assert.throws(() => parseAutomations([base, base]), /duplicated/);
  assert.throws(() => parseAutomations([{ ...base, dmText: '' }]), /pesan DM/);
  assert.throws(() => parseAutomations([{ ...base, replyLines: [] }]), /balasan komentar/);
});
