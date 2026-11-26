// Dry-run simulator: fires signed fake webhooks through the real Worker code and prints what
// WOULD be sent to Instagram. Nothing leaves your machine.
//
//   npm run simulate                      # built-in scenario
//   npm run simulate -- --url http://localhost:8787   # send to `wrangler dev` instead (uses IG_APP_SECRET env)
import worker from '../src/worker.js';
import { createFakeD1, commentPayload, signedRequest } from '../test/helpers.js';

const urlArg = process.argv.indexOf('--url');
const remote = urlArg > -1 ? process.argv[urlArg + 1] : null;
const secret = process.env.IG_APP_SECRET || 'sim-secret';

const scenario = [
  ['Keyword comment', commentPayload({ id: 'c1', text: 'send me the GUIDE please', username: 'fan_one' })],
  ['Same comment again (Meta retry)', commentPayload({ id: 'c1', text: 'send me the GUIDE please', username: 'fan_one' })],
  ['Comment without keyword', commentPayload({ id: 'c2', text: 'love this reel', username: 'fan_two' })],
  ['My own comment', commentPayload({ id: 'c3', text: 'guide', fromId: 'me', username: 'me' })],
  ['Keyword inside another word', commentPayload({ id: 'c4', text: 'guidebook?', username: 'fan_three' })],
];

if (remote) {
  for (const [label, payload] of scenario) {
    const res = await fetch(await signedRequest(`${remote}/api/dms/webhook`, payload, secret));
    console.log(`${label.padEnd(34)} -> HTTP ${res.status}`);
  }
  console.log('\nCheck the `wrangler dev` console for the dry-run outbox.');
  process.exit(0);
}

const env = {
  DB: createFakeD1(),
  DMS_DRY_RUN: '1',
  IG_USER_ID: 'me',
  IG_APP_SECRET: secret,
  WEBHOOK_VERIFY_TOKEN: 'sim',
  AUTOMATIONS: JSON.stringify([
    {
      id: 'guide',
      keywords: ['guide'],
      replyLines: ['Sent you a DM 📩', 'In your DMs 🙌'],
      dmText: 'Here you go 👇',
      link: 'https://example.com/guide',
      activeSince: '2020-01-01T00:00:00Z',
    },
  ]),
};

// Capture the Worker's console.log output so we can show the outbox per step.
const logs = [];
const origLog = console.log;
console.log = (...a) => logs.push(a.join(' '));

const report = [];
for (const [label, payload] of scenario) {
  const pending = [];
  const res = await worker.fetch(await signedRequest('https://sim.local/api/dms/webhook', payload, secret), env, {
    waitUntil: (p) => pending.push(p),
  });
  await Promise.all(pending);
  const lines = logs.splice(0);
  const results = lines.map((l) => JSON.parse(l)).find((o) => o.webhook)?.webhook ?? [];
  const outbox = lines.map((l) => JSON.parse(l)).find((o) => o.dryRunOutbox)?.dryRunOutbox ?? [];
  report.push({ label, status: res.status, results, outbox });
}
console.log = origLog;

for (const r of report) {
  console.log(`\n▶ ${r.label}  (HTTP ${r.status})`);
  for (const x of r.results) console.log(`   ${x.outcome.toUpperCase()}  ${x.reason ?? ''}`);
  for (const m of r.outbox) console.log(`   would POST ${m.path}  ${JSON.stringify(m.payload)}`);
}

const rows = env.DB.raw.prepare('SELECT comment_id, status, public_status FROM comments').all();
console.log('\nD1 rows:', rows.map((r) => ({ ...r })));
