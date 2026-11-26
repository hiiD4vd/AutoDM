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

function loginPage({ error, googleClientId, passwordEnabled }) {
  const google = googleClientId
    ? `<script src="https://accounts.google.com/gsi/client" async></script>
<div id="g_id_onload" data-client_id="${esc(googleClientId)}" data-callback="onGoogle" data-auto_prompt="false"></div>
<div class="lg-g"><div class="g_id_signin" data-type="standard" data-shape="pill" data-theme="outline" data-size="large" data-text="continue_with" data-logo_alignment="center" data-locale="id" data-width="320"></div></div>
<form id="gf" method="post" action="/admin/google"><input type="hidden" name="credential"></form>
<script>function onGoogle(r){var f=document.getElementById('gf');f.credential.value=r.credential;f.submit()}</script>`
    : '';
  const pw = passwordEnabled
    ? `${googleClientId ? '<div class="lg-or"><span>atau pakai password</span></div>' : ''}
<form method="post" action="/admin/login" class="lg-pw"><input type="password" name="password" placeholder="Password" required autocomplete="current-password">
<button class="lime">Masuk</button></form>`
    : '';
  const err = error
    ? `<div class="lg-err" role="alert"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>
<div><b>${esc(error)}</b>${/tidak diizinkan/.test(error) ? '<span>Pilih akun Google lain, atau minta pemilik dashboard menambahkan email ini.</span>' : ''}</div></div>`
    : '';
  return layout(
    'Masuk',
    `<style>
.main{padding:0!important}.page{max-width:none!important;padding:0!important;margin:0!important}
.lg{min-height:100vh;display:grid;place-items:center;padding:24px;position:relative;overflow:hidden}
.lg:before{content:"";position:absolute;inset:-20% -10% auto;height:70vh;pointer-events:none;
background:radial-gradient(40% 55% at 30% 30%,color-mix(in srgb,var(--lime) 34%,transparent),transparent 70%),radial-gradient(35% 50% at 72% 20%,color-mix(in srgb,var(--accent) 26%,transparent),transparent 70%);filter:blur(30px)}
.lg-card{position:relative;width:100%;max-width:400px;background:var(--card);border:1px solid var(--line);border-radius:24px;padding:36px 32px 28px;text-align:center;
box-shadow:0 1px 2px rgba(0,0,0,.04),0 24px 60px -20px rgba(0,0,0,.28)}
.lg-mark{width:56px;height:56px;border-radius:17px;background:var(--lime);color:var(--lime-fg);display:grid;place-items:center;margin:0 auto 18px;box-shadow:0 8px 24px -8px color-mix(in srgb,var(--lime) 70%,transparent)}
.lg-card h1{font-size:23px;letter-spacing:-.02em}
.lg-sub{color:var(--muted);margin:8px 0 26px;font-size:14.5px;line-height:1.55}
.lg-g{display:flex;justify-content:center;min-height:44px;color-scheme:light}
.lg-err{display:flex;gap:10px;text-align:left;background:var(--bad-bg);color:var(--bad);border-radius:14px;padding:12px 14px;margin:0 0 20px;font-size:13.5px;line-height:1.45}
.lg-err svg{flex:none;margin-top:1px}.lg-err b{display:block;font-weight:600;overflow-wrap:anywhere}.lg-err span{display:block;opacity:.85;margin-top:3px}
.lg-or{display:flex;align-items:center;gap:12px;color:var(--muted);font-size:12.5px;margin:22px 0 14px}.lg-or:before,.lg-or:after{content:"";flex:1;height:1px;background:var(--line)}
.lg-pw{display:grid;gap:10px}.lg-pw input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font:inherit}
.lg-pw button{width:100%;padding:12px;border-radius:12px}
.lg-foot{margin-top:26px;padding-top:18px;border-top:1px solid var(--line);color:var(--muted);font-size:12.5px;display:flex;gap:8px;justify-content:center;align-items:center}
.lg-by{position:relative;margin-top:18px;color:var(--muted);font-size:12.5px;text-align:center}.lg-by a{text-decoration:none;font-weight:600}
</style>
<div class="lg"><div><div class="lg-card">
<div class="lg-mark"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3 10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5L3 9.5 21 3z"/></svg></div>
<h1>PromptedSite DM</h1>
<p class="lg-sub">Balas komentar Instagram otomatis lewat DM.<br>Masuk untuk mengatur automasi kamu.</p>
${err}${google}${pw}
<div class="lg-foot"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>Hanya akun yang diizinkan yang bisa masuk</div>
</div><div class="lg-by">Dashboard untuk <a href="https://instagram.com/promptedsite" target="_blank" rel="noopener">@promptedsite</a></div></div></div>`,
    { bare: true },
  );
}

async function home({ store, meta, live, liveAt, url }) {
  const now = Date.now();
  const [profile, media, automations, cur, prev, stats] = await Promise.all([
    safe(() => meta.getProfile(), null),
    safe(() => meta.listMedia(12), []),
    store.listAutomations(),
    store.totals(now - 7 * DAY, now),
    store.totals(now - 14 * DAY, now - 7 * DAY),
    store.statsByAutomation(0),
  ]);
  const prevFollowers = await store.followersOnOrBefore(new Date(now - 7 * DAY).toISOString().slice(0, 10));
  const uncovered = media.filter((m) => !coveredBy(automations, m.id)).length;
  const cards = media
    .map((m) => {
      const a = coveredBy(automations, m.id);
      const thumb = m.thumbnail_url || m.media_url;
      const video = m.media_type === 'VIDEO' || m.media_type === 'REELS';
      return `<div class="ig"><div class="top">${profile?.profile_picture_url ? `<img class="avatar" src="${esc(profile.profile_picture_url)}" alt="">` : '<div class="avatar"></div>'}${esc(profile?.username ?? 'promptedsite')}</div>
<div class="media">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : ''}${video ? '<div class="play">▶</div>' : ''}</div>
<div class="meta"><span>♡ ${num(m.like_count)}</span><span>💬 ${num(m.comments_count)}</span></div>
<div class="cap">${esc(m.caption ?? '')}</div><div class="when">${ago(Date.parse(m.timestamp), now)}</div>
${a ? `<span class="tag ${TAG[a.status][0]}" title="${esc(a.name)}">${TAG[a.status][1]} · ${esc(a.name.slice(0, 22))}</span><a class="go" href="/admin/automations/${esc(a.id)}">Lihat automasi</a>` : `<span class="tag p-mute">Belum ada automasi</span><a class="go" href="/admin/automations/new?media=${esc(m.id)}">Buat automasi</a>`}</div>`;
    })
    .join('');
  const active = automations.filter((a) => a.status === 'live');
  const drafts = automations.filter((a) => a.status === 'draft').length;
  const body = `<div class="head"><div><h1>Halo @${esc(profile?.username ?? 'promptedsite')}! 👋</h1><div class="sub">${live ? 'Bot sedang LIVE.' : 'Bot dalam mode uji: tidak ada yang dikirim sampai dinyalakan.'}</div></div></div>
<section class="section"><div class="head"><div><h2>Aksi hari ini</h2><div class="sub">${media.length ? `${uncovered} postingan terbaru belum punya automasi.` : 'Postingan tidak bisa dimuat dari Instagram.'}</div></div>
<a class="btn sm" href="/admin">↻ Muat ulang</a></div><div class="posts-row">${cards || '<div class="card empty">Belum ada postingan yang bisa ditampilkan.</div>'}</div></section>
<section class="section"><div class="head"><div><h2>Ringkasan performa</h2><div class="sub">7 hari terakhir dibanding 7 hari sebelumnya</div></div></div>
<div class="stats">
<div class="card stat"><div class="k">DM terkirim</div><div class="ic">💬</div><div class="v">${num(cur.dms)}</div><small>⏳ Antre: ${num(cur.queued)}</small><div>${delta(cur.dms, prev.dms)}<small>vs 7 hari lalu</small></div></div>
<div class="card stat"><div class="k">Klik link</div><div class="ic">↗</div><div class="v">${num(cur.clicks)}</div><div>${delta(cur.clicks, prev.clicks)}<small>vs 7 hari lalu</small></div></div>
<div class="card stat"><div class="k">Leads (email)</div><div class="ic">👤</div><div class="v">${num(cur.leads)}</div><div>${delta(cur.leads, prev.leads)}<small>vs 7 hari lalu</small></div></div>
<div class="card stat"><div class="k">Total follower</div><div class="ic">👥</div><div class="v">${profile?.followers_count != null ? num(profile.followers_count) : '–'}</div><div>${profile?.followers_count != null ? delta(profile.followers_count, prevFollowers) : ''}<small>${prevFollowers == null ? 'dicatat harian mulai hari ini' : 'vs 7 hari lalu'}</small></div></div>
</div></section>
<section class="section"><div class="head"><div><h2>Automasi aktif (${active.length})</h2><div class="sub">Berjalan 24/7 mengumpulkan kontak</div></div><a class="btn sm" href="/admin/automations">Lihat semua →</a></div>
<div class="card tbl"><table>${TABLE_HEAD}${automationRows(active.slice(0, 6), stats) || `<tr><td colspan="6" class="empty">${drafts ? `Belum ada yang berjalan. ${drafts} automasi masih Draft. <a href="/admin/automations">Buka dan klik "Mulai automasi"</a>` : 'Belum ada automasi yang berjalan. <a href="/admin/automations/new">Buat sekarang</a>'}</td></tr>`}</table></div></section>`;
  return layout('Home', body, { tab: '', live, liveAt, profile, flash: flashFrom(url) });
}

async function automationsPage({ store, live, liveAt, url, profile }) {
  const [list, stats] = await Promise.all([store.listAutomations(), store.statsByAutomation(0)]);
  const order = { live: 0, paused: 1, draft: 2 };
  list.sort((x, y) => order[x.status] - order[y.status]);
  return layout(
    'Automasi',
    `<div class="head"><div><h1>Automasi</h1><div class="sub">Kalau dua automasi cocok dengan komentar yang sama, yang dibuat lebih dulu yang dipakai.</div></div>
<a class="btn lime" href="/admin/automations/new">${icon('plus', 16)} Automasi baru</a></div>
<div class="card tbl"><table>${TABLE_HEAD}${automationRows(list, stats) || '<tr><td colspan="6" class="empty">Belum ada automasi. <a href="/admin/templates">Mulai dari template</a></td></tr>'}</table></div>`,
    { tab: '/automations', live, liveAt, profile, flash: flashFrom(url) },
  );
}

function templatesPage({ live, liveAt, profile }) {
  const cards = Object.entries(TEMPLATES)
    .map(([key, t]) => `<div class="card tpl"><h3>${esc(t.title)}</h3><p>${esc(t.desc)}</p><a class="btn lime" href="/admin/automations/new?template=${key}">Pakai template</a></div>`)
    .join('');
  const blank = `<div class="card tpl"><h3>Kosong</h3><p>Mulai dari formulir kosong tanpa isi bawaan.</p><a class="btn" href="/admin/automations/new?template=blank">Mulai kosong</a></div>`;
  return layout('Template', `<div class="head"><div><h1>Template</h1><div class="sub">Titik awal yang sudah diisi. Semua bisa diubah sebelum dijalankan. Tombol "Automasi baru" otomatis memakai Template PromptedSite.</div></div></div><div class="tpls">${cards}${blank}</div>`, {
    tab: '/templates',
    live, liveAt,
    profile,
  });
}

async function contactsPage({ store, live, liveAt, profile }) {
  const list = await store.listContacts(1000);
  const now = Date.now();
  const emails = list.filter((c) => c.email).length;
  const rows = list
    .map(
      (c) => `<tr><td>${c.username ? '@' + esc(c.username) : `<span class="muted">${esc(c.igsid)}</span>`}</td><td>${c.email ? esc(c.email) : '<span class="muted">–</span>'}</td>
<td>${c.follows === 1 ? '<span class="pill p-ok">follow</span>' : c.follows === 0 ? '<span class="pill p-mute">belum</span>' : '<span class="muted">–</span>'}</td>
<td>${fmtDate(c.first_seen)}</td><td>${fmtDate(c.last_seen)}</td>
<td>${now - c.last_seen < DAY ? '<span class="pill p-ok">bisa di-DM</span>' : '<span class="pill p-mute">lewat 24 jam</span>'}</td></tr>`,
    )
    .join('');
  return layout(
    'Kontak',
    `<div class="head"><div><h1>Kontak</h1><div class="sub">${num(list.length)} kontak · ${num(emails)} email. Meta hanya mengizinkan DM dalam 24 jam setelah pesan/tombol terakhir dari orang itu.</div></div>
<a class="btn" href="/admin/contacts.csv">⬇ Unduh CSV</a></div>
<div class="card tbl scroll"><table><tr><th>Username</th><th>Email</th><th>Follow</th><th>Pertama</th><th>Terakhir</th><th>Jendela 24 jam</th></tr>
${rows || '<tr><td colspan="6" class="empty">Belum ada kontak. Kontak muncul saat orang menekan tombol, membalas, atau mengirim DM.</td></tr>'}</table></div>`,
    { tab: '/contacts', live, liveAt, profile },
  );
}

// Spreadsheet-safe CSV cell: quote when needed, neutralise formulas (=, +, -, @).
export function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function contactsCsv(store) {
  const list = await store.listContacts(100000);
  const lines = [['igsid', 'username', 'email', 'follows', 'first_seen', 'last_seen'].join(',')];
  for (const c of list) {
    lines.push([c.igsid, c.username, c.email, c.follows, new Date(c.first_seen).toISOString(), new Date(c.last_seen).toISOString()].map(csvCell).join(','));
  }
  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="kontak-promptedsite.csv"', 'Cache-Control': 'no-store' },
  });
}

async function analyticsPage({ store, live, liveAt, profile }) {
  const [days, list, stats] = await Promise.all([store.daily(30), store.listAutomations(), store.statsByAutomation(0)]);
  const max = (k) => Math.max(1, ...days.map((d) => d[k]));
  const sum = (k) => days.reduce((n, d) => n + d[k], 0);
  const bars = (k, cls = '') =>
    `<div class="bars">${days.map((d) => `<div class="${cls}" style="height:${Math.round((d[k] / max(k)) * 100)}%" title="${d.day}: ${d[k]}"></div>`).join('')}</div>
<div class="row muted" style="justify-content:space-between;font-size:11px"><span>${days[0].day}</span><span>${days.at(-1).day}</span></div>`;
  const rows = list
    .map((a) => {
      const s = stats[a.id] ?? {};
      return `<tr><td><a href="/admin/automations/${esc(a.id)}">${esc(a.name)}</a></td><td>${num(s.total ?? 0)}</td><td>${num(s.dms ?? 0)}</td><td>${num(s.button ?? 0)}</td>
<td>${num(s.email ?? 0)}</td><td>${num(s.click ?? 0)}</td><td>${pct(s.click ?? 0, s.dms ?? 0)}</td><td>${num(s.failed ?? 0)}</td></tr>`;
    })
    .join('');
  return layout(
    'Analitik',
    `<div class="head"><div><h1>Analitik</h1><div class="sub">30 hari terakhir</div></div></div>
<div class="stats"><div class="card stat"><div class="k">DM terkirim</div><div class="v">${num(sum('dms'))}</div></div>
<div class="card stat"><div class="k">Klik link</div><div class="v">${num(sum('clicks'))}</div></div>
<div class="card stat"><div class="k">Leads</div><div class="v">${num(sum('leads'))}</div></div>
<div class="card stat"><div class="k">CTR</div><div class="v">${pct(sum('clicks'), sum('dms'))}</div></div></div>
<div class="card section"><div class="row" style="justify-content:space-between"><h3>DM per hari</h3><div class="legend"><span><i style="background:var(--lime)"></i>DM</span></div></div>${bars('dms')}</div>
<div class="card section"><div class="row" style="justify-content:space-between"><h3>Klik link per hari</h3><div class="legend"><span><i style="background:var(--accent)"></i>Klik</span></div></div>${bars('clicks', 'c')}</div>
<div class="card tbl scroll section"><table><tr><th>Automasi</th><th>Komentar</th><th>DM</th><th>Tombol</th><th>Email</th><th>Klik</th><th>CTR</th><th>Gagal</th></tr>
${rows || '<tr><td colspan="8" class="empty">Belum ada data.</td></tr>'}</table></div>`,
    { tab: '/analytics', live, liveAt, profile },
  );
}

const KIND = { dm_keyword: 'Kata kunci via DM', button: 'Tombol ditekan', follow_gate: 'Diminta follow', email_ask: 'Diminta email', email: 'Email diterima', link: 'Link dikirim', click: 'Link diklik' };

async function activityPage({ store, live, liveAt, profile }) {
  const [comments, events] = await Promise.all([store.recentComments(100), store.recentEvents(100)]);
  const cRows = comments
    .map(
      (c) => `<tr><td>${fmtDate(c.created_at)}</td><td>${c.from_username ? '@' + esc(c.from_username) : esc(c.from_id ?? '–')}</td>
<td>${esc(c.automation_id)}</td><td>${statusPill(c.public_status)}</td><td>${statusPill(c.status)}</td><td class="muted">${esc(c.detail ?? '')}</td></tr>`,
    )
    .join('');
  const eRows = events
    .map(
      (e) => `<tr><td>${fmtDate(e.created_at)}</td><td>${e.username ? '@' + esc(e.username) : esc(e.igsid ?? '–')}</td>
<td>${esc(e.automation_id ?? '–')}</td><td>${esc(KIND[e.kind] ?? e.kind)}</td><td>${statusPill(e.status)}</td><td class="muted">${esc(e.detail ?? '')}</td></tr>`,
    )
    .join('');
  return layout(
    'Log aktivitas',
    `<div class="head"><div><h1>Log aktivitas</h1><div class="sub">Untuk mengecek kenapa sesuatu terkirim atau gagal.</div></div></div>
<div class="card tbl scroll"><div style="padding:14px 16px"><h3>Komentar (100 terakhir)</h3></div><table><tr><th>Waktu</th><th>Dari</th><th>Automasi</th><th>Balasan publik</th><th>DM</th><th>Keterangan</th></tr>
${cRows || '<tr><td colspan="6" class="empty">Belum ada komentar.</td></tr>'}</table></div>
<div class="card tbl scroll section"><div style="padding:14px 16px"><h3>DM, tombol, email &amp; klik (100 terakhir)</h3></div><table><tr><th>Waktu</th><th>Siapa</th><th>Automasi</th><th>Kejadian</th><th>Status</th><th>Keterangan</th></tr>
${eRows || '<tr><td colspan="6" class="empty">Belum ada.</td></tr>'}</table></div>`,
    { tab: '/activity', live, liveAt, profile },
  );
}

async function openEditor({ meta, live, liveAt, profile }, a, { isNew = false, error = null, status } = {}) {
  let media = [];
  let mediaError = null;
  try {
    media = await meta.listMedia(30);
  } catch (err) {
    mediaError = err.message;
  }
  const res = editorPage({ a, media, mediaError, isNew, error, live, liveAt, profile });
  return status ? new Response(await res.text(), { status, headers: res.headers }) : res;
}

function newAutomation({ meta, live, liveAt, url, profile }) {
  // "Automasi baru" starts from the house template; ?template=blank gives an empty form.
  const t = TEMPLATES[url.searchParams.get('template') ?? 'promptedsite'];
  const a = { status: 'draft', postMode: 'any', keywordMode: 'specific', keywords: [], publicReply: true, ...(t ? structuredClone(t.a) : {}) };
  const mediaParam = url.searchParams.get('media');
  if (mediaParam) {
    a.postMode = 'specific';
    a.mediaIds = [mediaParam];
  }
  return openEditor({ meta, live, liveAt, profile }, a, { isNew: true });
}

// ---------- router ----------

// deps: { store, meta, live, fetchImpl? } (meta is a non-dry-run client: the dashboard only reads from Meta)
export async function handleAdmin(request, env, deps) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/admin';
  const password = env.ADMIN_PASSWORD || '';
  const googleClientId = env.GOOGLE_CLIENT_ID || '';
  // Allowed Google accounts: the ADMIN_EMAILS secret plus the "admin_emails" setting (added without redeploying).
  const extraAdmins = await Promise.resolve(deps.store?.getSetting?.('admin_emails')).catch(() => null);
  const allowed = parseAllowlist(`${env.ADMIN_EMAILS ?? ''} ${extraAdmins ?? ''}`);
  const googleOn = Boolean(googleClientId && allowed.size);
  // Sessions are signed with a server secret (not the password), so either login method works.
  const sessionKey = env.SESSION_SECRET || env.IG_APP_SECRET || password;

  if ((!password && !googleOn) || !sessionKey) {
    return new Response('Dashboard belum aktif: set GOOGLE_CLIENT_ID + ADMIN_EMAILS, atau secret ADMIN_PASSWORD.', { status: 503 });
  }
  if (request.method === 'POST' && !sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  const loginOpts = { googleClientId: googleOn ? googleClientId : '', passwordEnabled: Boolean(password) };
  const loginError = async (error) =>
    new Response(await loginPage({ ...loginOpts, error }).text(), { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

  if (path === '/admin/google' && request.method === 'POST') {
    if (!googleOn) return loginError('Login Google belum diaktifkan.');
    const f = await request.formData();
    try {
      await verifyGoogleIdToken(f.get('credential'), { clientId: googleClientId, allowed, fetchImpl: deps.fetchImpl ?? fetch });
    } catch (err) {
      return loginError(err.message);
    }
    return redirect('/admin', await makeSessionCookie(sessionKey));
  }
  if (path === '/admin/login') {
    if (request.method === 'POST') {
      const f = await request.formData();
      if (password && (await passwordMatches(password, f.get('password')))) return redirect('/admin', await makeSessionCookie(sessionKey));
      return loginError('Password salah.');
    }
    return loginPage(loginOpts);
  }
  if (!(await isLoggedIn(request, sessionKey))) return redirect('/admin/login');
  if (path === '/admin/logout' && request.method === 'POST') return redirect('/admin/login', clearSessionCookie());

  const { store, meta, live, liveAt } = deps;
  const get = request.method === 'GET';
  const post = request.method === 'POST';
  // Profile (avatar, follower count) for the sidebar; optional.
  const profile = () => safe(() => meta.getProfile(), null);

  if (path === '/admin' && get) return home({ store, meta, live, liveAt, url });
  if (path === '/admin/live' && post) {
    const f = await request.formData();
    const on = f.get('live') === '1';
    await store.setSetting('live', on ? '1' : '0');
    if (on) await store.setSetting('live_at', ''); // switched on by hand: the schedule is no longer needed
    const ref = request.headers.get('referer');
    const back = ref?.startsWith(url.origin) ? new URL(ref).pathname : '/admin';
    return redirect(`${back}?msg=${on ? 'live_on' : 'live_off'}`);
  }
  if (path === '/admin/live-schedule' && post) {
    const f = await request.formData();
    const ref = request.headers.get('referer');
    const back = ref?.startsWith(url.origin) ? new URL(ref).pathname : '/admin';
    if (f.get('cancel') === '1') {
      await store.setSetting('live_at', '');
      return redirect(`${back}?msg=sched_off`);
    }
    const at = parseWib(String(f.get('at') ?? ''));
    if (!at || at <= Date.now()) return redirect(`${back}?msg=sched_bad`);
    await store.setSetting('live_at', String(at));
    return redirect(`${back}?msg=sched_on`);
  }
  if (path === '/admin/automations' && get) return automationsPage({ store, live, liveAt, url, profile: await profile() });
  if (path === '/admin/automations/new' && get) return newAutomation({ meta, live, liveAt, url, profile: await profile() });
  if (path === '/admin/templates' && get) return templatesPage({ live, liveAt, profile: await profile() });
  if (path === '/admin/contacts' && get) return contactsPage({ store, live, liveAt, profile: await profile() });
  if (path === '/admin/contacts.csv' && get) return contactsCsv(store);
  if (path === '/admin/analytics' && get) return analyticsPage({ store, live, liveAt, profile: await profile() });
  if (path === '/admin/activity' && get) return activityPage({ store, live, liveAt, profile: await profile() });

  if (path === '/admin/automations/save' && post) {
    const f = await request.formData();
    const raw = automationFromForm(f);
    const isNew = !f.get('id');
    const existing = isNew ? null : await store.getAutomation(raw.id);
    // Keep a "next post" automation locked to the post it already picked.
    if (raw.postMode === 'next' && existing?.postMode === 'next') raw.mediaIds = existing.mediaIds;
    try {
      const a = normalizeAutomation(raw, 'Automasi');
      await store.saveAutomation(a, Date.now());
      const msg = a.status === 'live' ? (existing?.status === 'live' ? 'saved' : 'started') : 'draft';
      return redirect(`/admin/automations?msg=${msg}`);
    } catch (err) {
      const shown = { ...raw, id: isNew ? '' : raw.id, status: existing?.status ?? 'draft' };
      return openEditor({ meta, live, liveAt, profile: await profile() }, shown, { isNew, error: err.message.replace(/^Automasi: /, ''), status: 400 });
    }
  }

  const m = path.match(/^\/admin\/automations\/([^/]+)(?:\/(toggle|delete|duplicate|rewind))?$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    const a = await store.getAutomation(id);
    if (!a) return layout('Tidak ditemukan', '<div class="card empty">Automasi tidak ditemukan. <a href="/admin/automations">Kembali</a></div>', { live, liveAt });
    if (!m[2] && get) return openEditor({ meta, live, liveAt, profile: await profile() }, a);
    if (m[2] === 'toggle' && post) {
      if (a.status === 'draft') return redirect(`/admin/automations/${encodeURIComponent(id)}`);
      const status = a.status === 'live' ? 'paused' : 'live';
      await store.saveAutomation({ ...a, status, enabled: status === 'live' }, Date.now());
      return redirect(`/admin/automations?msg=${status === 'live' ? 'resumed' : 'paused'}`);
    }
    if (m[2] === 'duplicate' && post) {
      const copy = { ...a, id: `${a.id.slice(0, 30)}-${Math.random().toString(36).slice(2, 6)}`, name: `${a.name} (salinan)`, status: 'draft', enabled: false, activeSince: Date.now() };
      if (copy.postMode === 'next') copy.mediaIds = [];
      await store.saveAutomation(copy, Date.now());
      return redirect('/admin/automations?msg=duplicated');
    }
    if (m[2] === 'rewind' && post) {
      if (a.status !== 'live') return redirect(`/admin/automations?rewind=${encodeURIComponent('jalankan automasi dulu (Live) sebelum Rewind.')}`);
      try {
        const r = await rewind({ store, meta, config: { igUserId: env.IG_USER_ID } }, a);
        const text = `${r.queued} komentar masuk antrean dari ${r.posts} postingan (${r.checked} dicek). DM dikirim bertahap tiap 5 menit${live ? '' : ', tapi bot sedang mode uji jadi tidak ada yang benar-benar dikirim'}.`;
        return redirect(`/admin/automations?rewind=${encodeURIComponent(text)}`);
      } catch (err) {
        return redirect(`/admin/automations?rewind=${encodeURIComponent(`gagal: ${err.message}`)}`);
      }
    }
    if (m[2] === 'delete' && post) {
      await store.deleteAutomation(id);
      return redirect('/admin/automations?msg=deleted');
    }
  }
  return new Response('Not found', { status: 404 });
}
