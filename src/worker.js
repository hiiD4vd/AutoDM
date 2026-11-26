// Cloudflare Worker entry point.
// Public routes: GET/POST /api/dms/webhook, GET /go/<automationId> (click tracking redirect),
//                GET /privacy, GET /data-deletion, GET /health.
// Dashboard:     /admin/* (password from the ADMIN_PASSWORD secret).
// Scheduled (Cron Trigger, every minute): read new DMs / button taps from the inbox;
//   every 5 min: retry queued private replies.
import { verifySignature } from './signature.js';
import { parseAutomations } from './config.js';
import { createMetaClient } from './meta.js';
import { createD1Store } from './store.js';
import { processWebhook, retryQueued, recordFollowersDaily, pollInbox } from './handler.js';
import { handleAdmin } from './admin.js';
import { PRIVACY_HTML, DELETION_HTML } from './pages.js';

// Automations live in D1. On the very first run the table is empty, so seed it from the
// AUTOMATIONS var (kept only as a starting point; edit them in /admin afterwards).
async function loadAutomations(store, env) {
  if ((await store.countAutomations()) === 0 && env.AUTOMATIONS) {
    for (const a of parseAutomations(env.AUTOMATIONS)) await store.saveAutomation(a, Date.now());
  }
  return store.listAutomations();
}

// Live switch: the dashboard setting wins; before anyone touched it, DMS_DRY_RUN decides.
// Scheduled switch-on: once the time in setting "live_at" has passed, turn sending on and clear it.
export async function activateIfDue(store, now = Date.now()) {
  const at = Number(await store.getSetting('live_at'));
  if (!(at > 0) || now < at) return null;
  await store.setSetting('live', '1');
  await store.setSetting('live_at', '');
  return at;
}

// Reads the inbox `times` times, `gapMs` apart, so a tapped button is answered within seconds.
export async function pollInboxLoop(deps, times = 4, gapMs = 15000, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const { store } = deps;
  let cursor = null;
  try {
    cursor = JSON.parse((await store.getSetting('inbox_cursor')) || 'null');
  } catch {}
  for (let i = 0; i < times; i++) {
    if (i) await sleep(gapMs);
    try {
      const r = await pollInbox(deps, cursor);
      if (JSON.stringify(r.cursor) !== JSON.stringify(cursor)) await store.setSetting('inbox_cursor', JSON.stringify(r.cursor));
      cursor = r.cursor;
      if (r.results.length) console.log(JSON.stringify({ inbox: r.results }));
    } catch (err) {
      console.error('inbox poll failed', err.message);
    }
  }
}

async function isLive(store, env) {
  const s = await store.getSetting('live');
  return s === null ? env.DMS_DRY_RUN !== '1' : s === '1';
}

function metaClient(env, { dryRun, outbox }) {
  return createMetaClient({
    token: env.IG_ACCESS_TOKEN,
    igUserId: env.IG_USER_ID,
    apiHost: env.IG_API_HOST || undefined,
    apiVersion: env.IG_API_VERSION || undefined,
    dryRun,
    outbox,
  });
}

async function buildDeps(env, origin) {
  const store = createD1Store(env.DB);
  const live = await isLive(store, env);
  const outbox = [];
  return {
    outbox,
    live,
    deps: {
      store,
      meta: metaClient(env, { dryRun: !live, outbox }),
      config: {
        igUserId: env.IG_USER_ID,
        hourlyLimit: Number(env.HOURLY_LIMIT || 750),
        baseUrl: (env.PUBLIC_URL || origin || '').replace(/\/+$/, '') || null,
        automations: await loadAutomations(store, env),
      },
    },
  };
}

