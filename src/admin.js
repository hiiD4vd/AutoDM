// /admin dashboard router and pages (Home, Automasi, Template, Kontak, Analitik, Log).
// Everything is editable here and takes effect on the next webhook, without a redeploy.
import { isLoggedIn, passwordMatches, makeSessionCookie, clearSessionCookie, sameOrigin } from './auth.js';
import { normalizeAutomation } from './config.js';
import { verifyGoogleIdToken, parseAllowlist } from './google.js';
import { rewind } from './handler.js';
import { editorPage, automationFromForm, TEMPLATES } from './editor.js';
import { esc, layout, statusPill, fmtDate, ago, num, pct, delta, icon } from './ui.js';

export { automationFromForm };

const DAY = 24 * 60 * 60 * 1000;

const FLASH = {
  saved: ['ok', 'Automasi disimpan.'],
  started: ['ok', 'Automasi berjalan (Live).'],
  draft: ['ok', 'Disimpan sebagai draft. Belum berjalan.'],
  paused: ['ok', 'Automasi dijeda.'],
  resumed: ['ok', 'Automasi berjalan lagi.'],
  deleted: ['ok', 'Automasi dihapus.'],
  duplicated: ['ok', 'Automasi diduplikasi sebagai draft.'],
  live_on: ['ok', 'Bot sekarang mengirim balasan & DM sungguhan.'],
  live_off: ['ok', 'Bot sekarang mode uji: hanya mencatat.'],
  sched_on: ['ok', 'Jadwal disimpan: bot menyala otomatis pada waktu itu.'],
  sched_off: ['ok', 'Jadwal nyala otomatis dibatalkan.'],
  sched_bad: ['err', 'Jadwal harus tanggal & jam di masa depan.'],
};
// "2026-12-25T00:00" typed in Jakarta time (UTC+7, no daylight saving) -> epoch ms, or null.
export function parseWib(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const t = Date.parse(`${value}:00+07:00`);
  return Number.isNaN(t) ? null : t;
}

const flashFrom = (url) => {
  const key = url.searchParams.get('msg');
  if (FLASH[key]) return { type: FLASH[key][0], text: FLASH[key][1] };
  const rw = url.searchParams.get('rewind');
  if (rw) return { type: 'ok', text: `Rewind: ${rw}` };
  return null;
};

const redirect = (to, cookie) => new Response(null, { status: 303, headers: { Location: to, ...(cookie ? { 'Set-Cookie': cookie } : {}) } });

// Runs fn and returns fallback if it throws or rejects (Meta reads are optional on every page).
async function safe(fn, fallback) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

// ---------- helpers ----------

const STEP_LABEL = { none: 'Langsung link', opening: 'DM pembuka', follow: 'Follow-gate', email: 'Minta email' };

function postSummary(a) {
  if (a.postMode === 'any') return 'Komentar di postingan apa saja';
  if (a.postMode === 'next') return a.mediaIds.length ? 'Komentar di postingan berikutnya (terkunci)' : 'Komentar di postingan berikutnya';
  return `Komentar di ${a.mediaIds.length} postingan`;
}

function summary(a) {
  const kw = a.keywordMode === 'any' ? 'kata apa saja' : a.keywords.map((k) => `"${k}"`).join(', ');
  return `${postSummary(a)} · ${kw} · ${STEP_LABEL[a.step.type]} · DM: "${a.dmText.slice(0, 60)}"`;
}

function thumbs(a) {
  const imgs = (a.posts ?? []).filter((p) => p.thumb).slice(0, 3);
  if (imgs.length) return `<div class="thumbs">${imgs.map((p) => `<img src="${esc(p.thumb)}" alt="">`).join('')}</div>`;
  return `<div class="thumbs"><div class="ph">${a.postMode === 'next' ? '⏭' : '▦'}</div></div>`;
}

function automationRows(list, stats) {
  return list
    .map((a) => {
      const s = stats[a.id] ?? {};
      const dms = s.dms ?? 0;
      const toggle =
        a.status === 'draft'
          ? `<a class="btn sm" href="/admin/automations/${esc(a.id)}">Lanjutkan edit</a>`
          : `<form method="post" action="/admin/automations/${esc(a.id)}/toggle"><button class="sm ${a.status === 'live' ? 'warnbtn' : 'lime'}">${a.status === 'live' ? '❚❚ Jeda' : '▶ Jalankan'}</button></form>`;
      return `<tr><td><div class="aname">${thumbs(a)}<div style="margin-left:12px"><a href="/admin/automations/${esc(a.id)}"><b>${esc(a.name)}</b></a><small title="${esc(summary(a))}">${esc(summary(a))}</small></div></div></td>
<td class="hide-sm">${num(dms)}</td><td class="hide-sm">${num(s.click ?? 0)}</td><td class="hide-sm">${pct(s.click ?? 0, dms)}</td><td>${statusPill(a.status)}</td>
<td><div class="row">${toggle}<details class="menu"><summary aria-label="Menu">⋮</summary><div class="pop">
<a href="/admin/automations/${esc(a.id)}">Edit</a>
<form method="post" action="/admin/automations/${esc(a.id)}/duplicate"><button>Duplikat</button></form>
<form method="post" action="/admin/automations/${esc(a.id)}/rewind" onsubmit="return confirm('Komentar 7 hari terakhir yang cocok akan masuk antrean DM. Lanjut?')"><button>⟲ Rewind komentar lama</button></form>
<form method="post" action="/admin/automations/${esc(a.id)}/delete" onsubmit="return confirm('Hapus automasi ini?')"><button class="danger">Hapus</button></form>
</div></details></div></td></tr>`;
    })
    .join('');
}

const TABLE_HEAD = '<tr><th>Nama</th><th class="hide-sm">DM</th><th class="hide-sm">Klik</th><th class="hide-sm">CTR</th><th>Status</th><th>Aksi</th></tr>';

// The automation shown on a post card: a live one first, then paused, then draft.
function coveredBy(automations, mediaId) {
  const covers = automations.filter((a) => a.postMode === 'any' || a.mediaIds.includes(mediaId));
  const rank = { live: 0, paused: 1, draft: 2 };
  return covers.sort((x, y) => rank[x.status] - rank[y.status])[0];
}

const TAG = { live: ['p-ok', 'Live'], paused: ['p-warn', 'Dijeda'], draft: ['p-mute', 'Draft'] };

// ---------- pages ----------

