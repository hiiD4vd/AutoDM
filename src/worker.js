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

function html(body) {
  return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api/dms/webhook' && request.method === 'GET') {
      // Meta's subscription handshake.
      const ok =
        url.searchParams.get('hub.mode') === 'subscribe' &&
        env.WEBHOOK_VERIFY_TOKEN &&
        url.searchParams.get('hub.verify_token') === env.WEBHOOK_VERIFY_TOKEN;
      return ok ? new Response(url.searchParams.get('hub.challenge') ?? '') : new Response('Forbidden', { status: 403 });
    }

    if (url.pathname === '/api/dms/webhook' && request.method === 'POST') {
      const raw = await request.text();
      const valid = await verifySignature(env.IG_APP_SECRET, raw, request.headers.get('x-hub-signature-256'));
      if (!valid) return new Response('Bad signature', { status: 401 });
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return new Response('Bad JSON', { status: 400 });
      }
      // Answer Meta immediately; do the work after the response.
      ctx.waitUntil(
        (async () => {
          const { deps, outbox } = await buildDeps(env, url.origin);
          const results = await processWebhook(payload, deps);
          if (results.length) console.log(JSON.stringify({ webhook: results }));
          if (outbox.length) console.log(JSON.stringify({ dryRunOutbox: outbox }));
        })().catch((err) => console.error('webhook processing failed', err)),
      );
      return new Response('EVENT_RECEIVED');
    }

    const go = url.pathname.match(/^\/go\/([^/]+)$/);
    if (go && request.method === 'GET') {
      const store = createD1Store(env.DB);
      const a = await store.getAutomation(decodeURIComponent(go[1]));
      const target = a?.links?.[Number(url.searchParams.get('l') || 0)]?.url ?? a?.link;
      if (!target) return new Response('Link not found', { status: 404 });
      const who = url.searchParams.get('u');
      ctx.waitUntil(
        store
          .logEvent({ automationId: a.id, igsid: who && /^\d{1,30}$/.test(who) ? who : null, kind: 'click', status: 'ok', now: Date.now() })
          .catch((err) => console.error('click log failed', err)),
      );
      return Response.redirect(target, 302);
    }

    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      const store = createD1Store(env.DB);
      await loadAutomations(store, env);
      // The dashboard only reads from Meta (post list), so it never needs dry-run.
      return handleAdmin(request, env, { store, meta: metaClient(env, { dryRun: false }), live: await isLive(store, env), liveAt: await store.getSetting('live_at') });
    }

    if (url.pathname === '/privacy') return html(PRIVACY_HTML);
    if (url.pathname === '/data-deletion') return html(DELETION_HTML);
    if (url.pathname === '/health') return new Response('ok');
    return new Response('Not found', { status: 404 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const switched = await activateIfDue(createD1Store(env.DB));
        if (switched) console.log(JSON.stringify({ scheduledLive: switched }));
        const { deps, outbox, live } = await buildDeps(env, null);
        // The cron fires every minute; the slower jobs keep their 5-minute rhythm.
        if (new Date(event?.scheduledTime ?? Date.now()).getUTCMinutes() % 5 === 0) {
          const results = await retryQueued(deps);
          if (results.length) console.log(JSON.stringify({ retry: results }));
          // Reads only, so it is fine to use the (possibly dry-run) client.
          const followers = await recordFollowersDaily(deps).catch((err) => console.error('follower snapshot failed', err.message));
          if (followers != null) console.log(JSON.stringify({ followers }));
        }
        // Button taps and DM replies are read from the inbox (works without messaging webhooks).
        if (live) await pollInboxLoop(deps, Number(env.INBOX_POLLS || 4), Number(env.INBOX_POLL_GAP_MS || 15000));
        if (outbox.length) console.log(JSON.stringify({ dryRunOutbox: outbox }));
      })(),
    );
  },
};
