// Shared dashboard layout: sidebar shell, design tokens, small HTML helpers.
// Layout follows CreatorFlow/ManyChat: fixed left sidebar, lime primary action, white cards.

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const fmtDate = (ms) =>
  ms ? new Date(ms).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '–';

export function ago(ms, now = Date.now()) {
  if (!ms) return '';
  const m = Math.floor((now - ms) / 60000);
  if (m < 60) return `${Math.max(m, 1)} MENIT LALU`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} JAM LALU`;
  const d = Math.floor(h / 24);
  if (d < 1) return 'HARI INI';
  if (d < 7) return `${d} HARI LALU`;
  return `${Math.floor(d / 7)} MINGGU LALU`;
}

export const num = (n) => Number(n ?? 0).toLocaleString('id-ID');
export const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%');

// "+24%" / "-67%" badge comparing this period with the previous one.
export function delta(cur, prev) {
  if (prev == null) return '<span class="delta flat">baru</span>';
  if (!prev) return cur ? '<span class="delta up">baru</span>' : '<span class="delta flat">0%</span>';
  const d = Math.round(((cur - prev) / prev) * 100);
  return `<span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}">${d > 0 ? '+' : ''}${d}%</span>`;
}

const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 8M22 21c0-3-2-5-4-6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  logout: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
};
export const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] ?? ''}</svg>`;

export const CSS = `
:root{--bg:#f7f7f8;--card:#fff;--fg:#121316;--muted:#6b7080;--line:#e8e8ec;--soft:#f1f1f4;
--lime:#d9f84a;--lime-fg:#121316;--lime-line:#b7d92a;--ink:#121316;--ink-fg:#fff;
--sw-on:#121316;--ok:#0f7b3f;--ok-bg:#e3f8eb;--warn:#a15c00;--warn-bg:#fff3d6;--bad:#c0262d;--bad-bg:#fde7e8;--accent:#5b4cf0}
@media (prefers-color-scheme:dark){:root{--bg:#0d0e11;--card:#16181d;--fg:#eceef2;--muted:#9aa0ad;--line:#262931;--soft:#1e2027;
--ink:#eceef2;--ink-fg:#121316;--sw-on:#9fc51f;--ok:#4ade80;--ok-bg:#0f2a1a;--warn:#fbbf24;--warn-bg:#2b2108;--bad:#f87171;--bad-bg:#2c1214;--accent:#a197ff}}
*{box-sizing:border-box}html,body{margin:0}body{background:var(--bg);color:var(--fg);font:14px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:inherit}h1,h2,h3{margin:0;letter-spacing:-.01em}h1{font-size:22px}h2{font-size:17px}h3{font-size:15px}
.shell{display:grid;grid-template-columns:232px 1fr;min-height:100vh}
.side{background:var(--card);border-right:1px solid var(--line);padding:18px 14px;display:flex;flex-direction:column;gap:6px;position:sticky;top:0;height:100vh}
.logo{font-weight:800;letter-spacing:.04em;font-size:15px;padding:4px 8px 10px}
.acct{display:flex;gap:10px;align-items:center;padding:10px 8px;border-bottom:1px solid var(--line);margin-bottom:10px}
.avatar{width:34px;height:34px;border-radius:50%;background:var(--soft);object-fit:cover;flex:none}
.acct b{display:block;font-size:13px}.acct span{font-size:12px;color:var(--muted)}
.btn-new{display:flex;gap:8px;align-items:center;justify-content:center;background:var(--lime);color:var(--lime-fg);border:1px solid var(--lime-line);
font-weight:700;border-radius:12px;padding:11px;text-decoration:none;margin-bottom:12px}
.nav a{display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:10px;text-decoration:none;color:var(--muted);font-weight:500}
.nav a:hover{background:var(--soft);color:var(--fg)}.nav a.on{background:var(--soft);color:var(--fg);font-weight:600}
.side-foot{margin-top:auto;display:flex;flex-direction:column;gap:8px}
.mode{border-radius:12px;padding:10px;font-size:12px}.mode b{display:block;font-size:13px}.mode button{margin-top:8px;width:100%}
.main{padding:28px 32px 60px;min-width:0}.page{max-width:1080px;margin:0 auto}
.head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin:0 0 16px}
.sub{color:var(--muted);font-size:13px;margin-top:2px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}
.section{margin-top:28px}
.stats{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
.stat{position:relative}.stat .k{font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--muted);text-transform:uppercase}
.stat .v{font-size:28px;font-weight:800;margin:6px 0 4px}.stat .ic{position:absolute;right:16px;top:16px;width:36px;height:36px;border-radius:10px;background:var(--soft);display:grid;place-items:center}
.stat small{color:var(--muted);font-size:12px}
.delta{display:inline-block;font-size:11px;font-weight:700;padding:1px 6px;border-radius:6px;margin-right:4px}
.delta.up{background:var(--ok-bg);color:var(--ok)}.delta.down{background:var(--bad-bg);color:var(--bad)}.delta.flat{background:var(--soft);color:var(--muted)}
.posts-row{display:flex;gap:14px;overflow-x:auto;padding-bottom:8px;scroll-snap-type:x mandatory}
.ig{flex:none;width:186px;background:#0b0b0d;color:#fff;border-radius:16px;padding:10px;scroll-snap-align:start;display:flex;flex-direction:column;gap:6px}
.ig .top{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600}.ig .top .avatar{width:20px;height:20px}
.ig .media{position:relative;aspect-ratio:4/5;background:#1b1b1f;border-radius:6px;overflow:hidden}
.ig .media img{width:100%;height:100%;object-fit:cover;display:block}.ig .play{position:absolute;inset:0;display:grid;place-items:center;font-size:26px;text-shadow:0 1px 6px #000}
.ig .meta{font-size:12px;display:flex;gap:10px}.ig .cap{font-size:11px;line-height:1.35;color:#ddd;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:30px}
.ig .when{font-size:10px;color:#999;letter-spacing:.04em}.ig .tag{font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px;align-self:flex-start;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ig a.go{background:#fff;color:#111;border-radius:10px;text-align:center;font-weight:700;font-size:12px;padding:8px;text-decoration:none;margin-top:auto}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px 10px;border-bottom:1px solid var(--line);vertical-align:middle}
th{font-size:11px;font-weight:700;color:var(--muted);letter-spacing:.06em;text-transform:uppercase;background:var(--soft)}
tr:last-child td{border-bottom:0}.tbl{padding:0}.tbl th:first-child{border-top-left-radius:16px}.tbl th:last-child{border-top-right-radius:16px}.scroll{overflow-x:auto}
@media (max-width:700px){.hide-sm{display:none}}
.aname{display:flex;gap:10px;align-items:center}.thumbs{display:flex}.thumbs img,.thumbs .ph{width:36px;height:36px;border-radius:8px;object-fit:cover;border:2px solid var(--card);margin-right:-10px;background:var(--soft);display:grid;place-items:center;font-size:16px}
.aname b{display:block}.aname small{color:var(--muted);display:block;max-width:clamp(140px,28vw,420px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:12px;font-weight:700}
.p-ok{background:var(--ok-bg);color:var(--ok)}.p-warn{background:var(--warn-bg);color:var(--warn)}.p-bad{background:var(--bad-bg);color:var(--bad)}.p-mute{background:var(--soft);color:var(--muted)}
button,.btn{font:inherit;font-weight:600;border:1px solid var(--line);background:var(--card);color:var(--fg);padding:8px 14px;border-radius:10px;cursor:pointer;text-decoration:none;display:inline-flex;gap:6px;align-items:center;justify-content:center}
button:hover,.btn:hover{border-color:var(--muted)}
.lime{background:var(--lime);color:var(--lime-fg);border-color:var(--lime-line)}.dark{background:var(--ink);color:var(--ink-fg);border-color:var(--ink)}
.warnbtn{border-color:#f5b041;color:var(--warn)}.danger{color:var(--bad)}.sm{padding:5px 10px;font-size:12px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.muted{color:var(--muted)}.right{margin-left:auto}
details.menu{position:relative;display:inline-block}details.menu summary{list-style:none;cursor:pointer;padding:6px 10px;border-radius:8px}
details.menu summary::-webkit-details-marker{display:none}details.menu[open] summary{background:var(--soft)}
details.menu .pop{position:absolute;right:0;top:110%;z-index:5;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:6px;min-width:190px;box-shadow:0 8px 24px rgba(0,0,0,.12)}
details.menu .pop a,details.menu .pop button{display:block;width:100%;text-align:left;border:0;background:none;padding:8px 10px;border-radius:8px;font-weight:500;text-decoration:none}
details.menu .pop a:hover,details.menu .pop button:hover{background:var(--soft)}
.flash{padding:12px 16px;border-radius:12px;margin-bottom:16px;font-weight:500}.flash.ok{background:var(--ok-bg);color:var(--ok)}.flash.err{background:var(--bad-bg);color:var(--bad)}
.empty{text-align:center;padding:40px 16px;color:var(--muted)}
.tpls{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}.tpl h3{margin-bottom:6px}.tpl p{color:var(--muted);margin:0 0 14px;min-height:42px}
.bars{display:flex;align-items:flex-end;gap:3px;height:160px;padding-top:10px}.bars div{flex:1;background:var(--lime);border-radius:4px 4px 0 0;min-height:2px;position:relative}
.bars div.c{background:var(--accent)}.legend{display:flex;gap:16px;font-size:12px;color:var(--muted)}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
@media (max-width:860px){.shell{grid-template-columns:1fr}.side{position:static;height:auto;flex-direction:row;flex-wrap:wrap;align-items:center;padding:10px 12px;gap:4px}
.logo,.acct,.side-foot .mode small{display:none}.btn-new{margin:0;padding:8px 12px}.nav{display:flex;flex-wrap:wrap;gap:2px;width:100%}.nav a span{display:none}
.side-foot{margin:0;flex-direction:row;width:100%}.main{padding:18px 16px 60px}}
`;

const NAV = [
  ['', 'Home', 'home'],
  ['/automations', 'Automasi', 'bolt'],
  ['/templates', 'Template', 'layers'],
  ['/contacts', 'Kontak', 'users'],
  ['/analytics', 'Analitik', 'chart'],
  ['/activity', 'Log aktivitas', 'list'],
];

// opts: { tab, live, profile, wide, bare }
export function layout(title, body, opts = {}) {
  const { tab = null, live = false, liveAt = null, profile = null, bare = false, flash = null } = opts;
  // Scheduled switch-on (only meaningful while off).
  const at = !live && Number(liveAt) > 0 ? Number(liveAt) : null;
  const schedule = live
    ? ''
    : at
      ? `<form method="post" action="/admin/live-schedule" class="mode p-mute"><b>⏰ Nyala otomatis</b><small>${esc(fmtDate(at))} WIB</small><input type="hidden" name="cancel" value="1"><button class="sm">Batalkan jadwal</button></form>`
      : `<details class="mode p-mute"><summary><b style="display:inline">⏰ Jadwalkan nyala</b></summary><form method="post" action="/admin/live-schedule"><small>Tanggal &amp; jam (WIB)</small><input type="datetime-local" name="at" required style="width:100%;margin-top:6px"><button class="sm">Simpan jadwal</button></form></details>`;
  const flashHtml = flash ? `<div class="flash ${flash.type === 'err' ? 'err' : 'ok'}">${esc(flash.text)}</div>` : '';
  const content = bare
    ? `<main class="main"><div class="page">${flashHtml}${body}</div></main>`
    : `<div class="shell"><aside class="side">
<div class="logo">PROMPTEDSITE DM</div>
<div class="acct">${profile?.profile_picture_url ? `<img class="avatar" src="${esc(profile.profile_picture_url)}" alt="">` : '<div class="avatar"></div>'}
<div><b>@${esc(profile?.username ?? 'promptedsite')}</b><span>${profile?.followers_count != null ? `${num(profile.followers_count)} follower` : 'Instagram'}</span></div></div>
<a class="btn-new" href="/admin/automations/new">${icon('plus')} Automasi baru</a>
<nav class="nav">${NAV.map(([p, label, ic]) => `<a href="/admin${p}" class="${tab === p ? 'on' : ''}">${icon(ic)}<span>${label}</span></a>`).join('')}</nav>
<div class="side-foot"><form method="post" action="/admin/live" class="mode ${live ? 'p-ok' : 'p-warn'}">
<b>${live ? '● LIVE' : '● Mode uji'}</b><small>${live ? 'Bot mengirim balasan & DM sungguhan.' : 'Bot hanya mencatat, tidak mengirim.'}</small>
<input type="hidden" name="live" value="${live ? '0' : '1'}"><button class="sm ${live ? '' : 'lime'}">${live ? 'Matikan' : 'Nyalakan kirim'}</button></form>
${schedule}
<form method="post" action="/admin/logout"><button class="sm" style="width:100%">${icon('logout', 14)} Keluar</button></form></div>
</aside><main class="main"><div class="page">${flashHtml}${body}</div></main></div>`;
  return new Response(
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · PromptedSite DM</title><style>${CSS}</style></head><body>${content}</body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' } },
  );
}

export const statusPill = (s) => {
  const cls = { live: 'p-ok', sent: 'p-ok', ok: 'p-ok', paused: 'p-warn', dry_run: 'p-warn', queued: 'p-warn', processing: 'p-warn', draft: 'p-mute', failed: 'p-bad', off: 'p-mute', skipped: 'p-mute' }[s] ?? 'p-mute';
  const label = { live: 'Live', paused: 'Dijeda', draft: 'Draft', sent: 'terkirim', ok: 'ok', dry_run: 'uji', queued: 'antre', processing: 'proses', failed: 'gagal', off: 'mati', skipped: 'dilewati' }[s] ?? s ?? '–';
  return `<span class="pill ${cls}">${esc(label)}</span>`;
};
