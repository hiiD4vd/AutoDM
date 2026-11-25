// Automation editor, modelled on CreatorFlow: live phone preview on the left (Post / Comments / DM tabs),
// numbered step cards with toggles on the right. Plain server-rendered form + a small inline script.
import { esc, layout } from './ui.js';
import { MAX_KEYWORDS, MAX_DM, MAX_LINKS, MAX_REPLY_LINES } from './config.js';

export const SUGGESTED_KEYWORDS = ['link', 'guide', 'mau', 'info', 'harga', 'order', 'promo', 'ebook'];

export const DM_TEMPLATES = [
  ['Kirim link', 'Ini linknya 👇 Semoga bermanfaat ya!'],
  ['Guide / ebook', 'Makasih udah komen! 🙌 Ini guide lengkapnya, simpan baik-baik ya 👇'],
  ['Produk', 'Ini link produknya 👇 Kalau ada pertanyaan, balas DM ini aja ya.'],
  ['Promo', 'Kode promo kamu: PROMPTED10 🎉 Pakai di link ini 👇'],
];

export const TEMPLATES = {
  // The house template: everything every @promptedsite automation shares. Only the post, keyword,
  // the template name in the DM and the link change per automation.
  promptedsite: {
    title: 'Template PromptedSite ⭐',
    desc: 'Sama seperti automasi yang sudah jalan: follow dulu, tombol "Following", lalu link. Tinggal isi post, kata kunci, pesan dan link.',
    a: { name: '', lang: 'en', keywordMode: 'specific', keywords: [], postMode: 'specific', publicReply: true,
      replyLines: ['Thanks! Please see DMs.', 'Sent you a message! Check it out!', 'Nice! Check your DMs!'],
      step: { type: 'follow', buttonLabel: 'Following', profileUrl: 'https://instagram.com/promptedsite',
        text: 'Hey! I\'m an intern at Prompted Site. My boss told me to get 10k followers before end of this month. Please help me reach this goal by following this account.\n\nOnce you\'ve followed, tap "Following" below and I\'ll send it right over 👇' },
      dmText: 'Hey! ⚡\n\nWant the exact [NAMA TEMPLATE] template from the Reel?\n\nTap below and I’ll send it over.',
      linkLabel: 'Get the template ⚡' },
  },
  guide: {
    title: 'Kirim guide / ebook',
    desc: 'Orang komen kata kunci, dapat pesan pembuka dengan tombol, lalu link guide.',
    a: { name: 'Guide gratis', keywordMode: 'specific', keywords: ['guide'], postMode: 'any', publicReply: true,
      replyLines: ['Sudah dikirim ke DM 📩', 'Cek DM ya ✨', 'Meluncur ke DM 🙌'], step: { type: 'opening' },
      dmText: 'Makasih udah komen! 🙌 Ini guide lengkapnya 👇', linkLabel: 'Buka guide' },
  },
  follow: {
    title: 'Follow dulu baru dapat link',
    desc: 'Menambah follower: link hanya dikirim setelah orang follow @promptedsite.',
    a: { name: 'Follow-gate', keywordMode: 'specific', keywords: ['link'], postMode: 'any', publicReply: true,
      replyLines: ['Cek DM ya ✨', 'Sudah dikirim 📩'], step: { type: 'follow' },
      dmText: 'Makasih sudah follow! 🙏 Ini linknya 👇', linkLabel: 'Buka link' },
  },
  email: {
    title: 'Kumpulkan email (leads)',
    desc: 'Minta email lewat DM, simpan di Kontak, lalu kirim link sebagai hadiah.',
    a: { name: 'Kumpulkan email', keywordMode: 'specific', keywords: ['mau'], postMode: 'any', publicReply: true,
      replyLines: ['Cek DM ya ✨'], step: { type: 'email' },
      dmText: 'Makasih! Email kamu sudah tercatat ✅ Ini hadiahnya 👇', linkLabel: 'Ambil hadiah' },
  },
  product: {
    title: 'Link produk',
    desc: 'Balas pertanyaan harga/order dengan link produk langsung, tanpa langkah tambahan.',
    a: { name: 'Link produk', keywordMode: 'specific', keywords: ['harga', 'order', 'link'], postMode: 'any', publicReply: true,
      replyLines: ['Info lengkap sudah di DM ya 📩'], step: { type: 'none' },
      dmText: 'Ini link produknya 👇 Kalau ada pertanyaan, balas DM ini aja ya.', linkLabel: 'Lihat produk' },
  },
};

const STEP_DEFAULTS = {
  opening: { text: 'Hai! 👋 Tekan tombol di bawah dan linknya langsung aku kirim.', label: 'Kirim linknya' },
  follow: { text: 'Hai! 👋 Follow @promptedsite dulu ya, lalu tekan tombol di bawah untuk dapat linknya.', label: 'Sudah follow' },
  ask: { text: 'Hai! 👋 Bantu kami dengan follow @promptedsite ya 🙏', label: 'Follow @promptedsite' },
  email: { text: 'Hai! 👋 Balas pesan ini dengan email kamu, nanti linknya langsung aku kirim.', label: '' },
};

const EDITOR_CSS = `
.ed-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:-8px 0 18px}
.ed-top input[name=name]{font:inherit;font-size:20px;font-weight:800;border:1px solid transparent;background:transparent;color:var(--fg);border-radius:10px;padding:4px 8px;min-width:0;flex:1}
.ed-top input[name=name]:hover,.ed-top input[name=name]:focus{border-color:var(--line);background:var(--card);outline:none}
.ed{display:grid;grid-template-columns:minmax(300px,1fr) minmax(340px,420px);gap:24px;align-items:start}
.stage{position:sticky;top:20px;background-color:var(--soft);background-image:radial-gradient(var(--line) 1px,transparent 1px);background-size:16px 16px;border-radius:20px;padding:20px;display:flex;flex-direction:column;align-items:center;gap:14px;min-height:640px}
.stage .lbl{align-self:flex-start;font-weight:700;font-size:13px}
.phone{width:290px;height:560px;background:#000;border-radius:42px;border:8px solid #1d1d22;box-shadow:0 20px 50px rgba(0,0,0,.25);color:#fff;display:flex;flex-direction:column;overflow:hidden;font-size:12px}
.ph-status{display:flex;justify-content:space-between;padding:8px 18px 4px;font-weight:600;font-size:11px}
.ph-head{display:flex;align-items:center;gap:8px;padding:6px 12px 10px;border-bottom:1px solid #222;font-weight:700}
.ph-head .avatar{width:24px;height:24px}.ph-body{flex:1;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.ph-nav{display:flex;justify-content:space-around;padding:10px 0 14px;border-top:1px solid #222;opacity:.8;font-size:15px}
.ph-empty{margin:auto;border:1px dashed #444;border-radius:10px;padding:18px;text-align:center;color:#aaa}
.ph-post img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:4px;display:block}
.ph-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:2px}.ph-grid img,.ph-grid div{width:100%;aspect-ratio:1;object-fit:cover;background:#222}
.cm{display:flex;gap:8px}.cm .avatar{width:26px;height:26px;flex:none}.cm b{margin-right:4px}.cm.reply{margin-left:32px}
.bub{max-width:82%;padding:8px 11px;border-radius:16px;line-height:1.35;white-space:pre-wrap;word-break:break-word}
.bub.bot{background:#262629;align-self:flex-start;border-bottom-left-radius:4px}.bub.me{background:#5b4cf0;align-self:flex-end;border-bottom-right-radius:4px}
.bub .b{display:block;margin-top:8px;background:#3a3a3f;border-radius:10px;text-align:center;padding:7px;font-weight:700}
.tap{align-self:center;font-size:10px;color:#888}
.tabs{display:inline-flex;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:3px}
.tabs button{border:0;background:none;padding:6px 16px;border-radius:9px}.tabs button.on{background:var(--ink);color:var(--ink-fg)}
.step{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:16px}
.step>h3{display:flex;gap:10px;align-items:center;margin-bottom:12px}.step>h3 i{font-style:normal;width:24px;height:24px;border-radius:50%;background:var(--soft);display:grid;place-items:center;font-size:12px}
.opt{border:1px solid var(--line);border-radius:12px;padding:12px;display:block}
.opt>.oh{display:flex;justify-content:space-between;align-items:center;gap:10px;cursor:pointer}.opt small{display:block;color:var(--muted)}
.or{text-align:center;color:var(--muted);font-size:11px;margin:8px 0}
.sw{appearance:none;-webkit-appearance:none;width:38px;height:22px;border-radius:99px;background:var(--line);position:relative;cursor:pointer;flex:none;margin:0;transition:.15s}
.sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.15s;box-shadow:0 1px 2px rgba(0,0,0,.3)}
.sw:checked{background:var(--sw-on)}.sw:checked::after{left:19px}
.reveal{display:none;margin-top:12px}.opt.on .reveal{display:block}.opt.on{border-color:var(--sw-on)}
.pgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.pgrid label{position:relative;cursor:pointer;border-radius:8px;overflow:hidden;border:2px solid transparent}
.pgrid label.more{display:none}.pgrid.all label.more{display:block}
.pgrid img,.pgrid .ph{width:100%;aspect-ratio:1;object-fit:cover;display:block;background:var(--soft)}
.pgrid input{position:absolute;top:5px;left:5px;accent-color:#5b4cf0}.pgrid label:has(input:checked){border-color:#5b4cf0}
.pgrid span{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent,#000a);color:#fff;font-size:10px;padding:8px 5px 3px}
.fld{margin-top:10px}.fld label{display:block;font-weight:600;font-size:12px;margin-bottom:4px}
.fld input[type=text],.fld input[type=url],.fld textarea,.fld select{width:100%;font:inherit;padding:9px 11px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--fg)}
.fld textarea{min-height:90px;resize:vertical}.count{text-align:right;font-size:11px;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.chip{background:var(--soft);border:1px solid var(--line);border-radius:99px;padding:3px 10px;font-size:12px;font-weight:600;cursor:pointer}
.chip.k{background:var(--ink);color:var(--ink-fg);border-color:var(--ink)}.chip.k b{margin-left:6px;opacity:.7}
.err-box{background:var(--bad-bg);color:var(--bad);padding:12px 14px;border-radius:12px;margin-bottom:14px;font-weight:600}
details.adv summary{cursor:pointer;font-weight:700;padding:4px 0}
@media (max-width:980px){.ed{grid-template-columns:1fr}.stage{position:static;min-height:0}}
`;

function toggleOpt(name, value, checked, title, hint, inner = '', type = 'radio') {
  return `<div class="opt ${checked ? 'on' : ''}" data-opt><label class="oh"><span><b>${title}</b>${hint ? `<small>${hint}</small>` : ''}</span>
<input class="sw" type="${type}" name="${name}" value="${value}" ${checked ? 'checked' : ''}></label>${inner ? `<div class="reveal">${inner}</div>` : ''}</div>`;
}

// a: automation-like object (may be partial for new ones). media: posts from Meta (may be empty).
export function editorPage({ a, media, mediaError, isNew, error, live, liveAt, profile }) {
  const selected = new Set(a.mediaIds ?? []);
  const known = new Map(media.map((m) => [m.id, m]));
  for (const p of a.posts ?? []) if (!known.has(p.id)) known.set(p.id, { id: p.id, thumbnail_url: p.thumb, caption: p.caption });
  const posts = [...known.values()];
  posts.sort((x, y) => Number(selected.has(y.id)) - Number(selected.has(x.id)));
  const postMode = a.postMode ?? 'any';
  const keywordMode = a.keywordMode ?? 'specific';
  const stepType = a.step?.type ?? 'none';
  const stepText = (t) => (stepType === t && a.step?.text) || STEP_DEFAULTS[t].text;
  const stepLabel = (t) => (stepType === t && a.step?.buttonLabel) || STEP_DEFAULTS[t].label;

  const grid = posts
    .map((m, i) => {
      const thumb = m.thumbnail_url || m.media_url || '';
      const cap = (m.caption ?? '').slice(0, 80);
      return `<label class="${i >= 6 && !selected.has(m.id) ? 'more' : ''}" title="${esc(m.caption ?? '')}">
<input type="checkbox" name="mediaIds" value="${esc(m.id)}" ${selected.has(m.id) ? 'checked' : ''}>
${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : '<div class="ph"></div>'}<span>♥ ${m.like_count ?? '–'} · 💬 ${m.comments_count ?? '–'}</span>
<input type="hidden" name="post_${esc(m.id)}" value="${esc(JSON.stringify({ thumb, caption: cap }))}"></label>`;
    })
    .join('');

  const postsJson = JSON.stringify(posts.map((m) => ({ id: m.id, thumb: m.thumbnail_url || m.media_url || '', caption: (m.caption ?? '').slice(0, 160) }))).replace(/</g, '\\u003c');
  const prof = JSON.stringify({ username: profile?.username ?? 'promptedsite', pic: profile?.profile_picture_url ?? '' }).replace(/</g, '\\u003c');
  const status = a.status ?? 'draft';
  const links = a.links?.length ? a.links : a.link ? [{ title: a.linkLabel, url: a.link }] : [];
  const linkRow = (l, i) => `<div class="lrow" style="border:1px solid var(--line);border-radius:12px;padding:10px;margin-bottom:8px">
<div class="row" style="justify-content:space-between"><b style="font-size:12px">Link ${i + 1}</b><button type="button" class="sm danger" data-rmlink>Hapus</button></div>
<div class="fld"><label>Tulisan tombol (maks 20)</label><input type="text" name="linkTitle" maxlength="20" value="${esc(l.title ?? 'Buka link')}"></div>
<div class="fld"><label>URL (https://)</label><input type="url" name="linkUrl" value="${esc(l.url ?? '')}" placeholder="https://promptedsite.com/..."></div></div>`;
  const linkRows = links.map(linkRow).join('');
  const linkTpl = JSON.stringify(linkRow({ title: 'Buka link', url: '' }, 0)).replace(/</g, '\\u003c');

  const body = `<form method="post" action="/admin/automations/save" id="ed">
<input type="hidden" name="id" value="${esc(a.id ?? '')}"><input type="hidden" name="activeSince" value="${esc(a.activeSince ?? '')}">
<input type="hidden" name="status" value="${esc(status)}">
<div class="ed-top"><a class="btn sm" href="/admin/automations">←</a>
<input type="text" name="name" value="${esc(a.name ?? '')}" placeholder="Nama automasi" required aria-label="Nama automasi">
${status === 'live' ? '<span class="pill p-ok">Live</span>' : status === 'paused' ? '<span class="pill p-warn">Dijeda</span>' : '<span class="pill p-mute">Draft</span>'}
<button name="intent" value="draft" formnovalidate>${status === 'live' ? 'Jeda & simpan draft' : 'Simpan draft'}</button>
<button name="intent" value="live" class="lime">▶ ${status === 'live' ? 'Simpan' : 'Mulai automasi'}</button></div>
${error ? `<div class="err-box">${esc(error)}</div>` : ''}
<div class="ed"><div class="stage"><span class="lbl">Preview automasi</span>
<div class="phone"><div class="ph-status"><span>9:41</span><span>▮▮ ◔</span></div>
<div class="ph-head" id="pv-head"></div><div class="ph-body" id="pv"></div><div class="ph-nav">⌂ ▶ ✈ ⌕ ◯</div></div>
<div class="tabs" id="pv-tabs"><button type="button" data-t="post" class="on">Post</button><button type="button" data-t="comments">Komentar</button><button type="button" data-t="dm">DM</button></div></div>

<div>
<section class="step"><h3><i>1</i>Saat orang berkomentar di</h3>
${toggleOpt('postMode', 'specific', postMode === 'specific', 'Postingan atau reel tertentu', 'Pilih satu atau beberapa',
    mediaError
      ? `<div class="err-box">Daftar postingan tidak bisa dimuat: ${esc(mediaError)}</div>`
      : `<div class="pgrid" id="pgrid">${grid || '<span class="muted">Belum ada postingan.</span>'}</div>${posts.length > 6 ? '<p><button type="button" class="sm" id="more" style="width:100%">Tampilkan lebih banyak</button></p>' : ''}`)}
<div class="or">ATAU</div>
${toggleOpt('postMode', 'next', postMode === 'next', 'Postingan atau reel berikutnya', a.postMode === 'next' && a.mediaIds?.length ? 'Sudah terkunci ke postingan terbaru setelah automasi dibuat' : 'Otomatis memakai postingan pertama yang terbit setelah automasi dimulai')}
<div class="or">ATAU</div>
${toggleOpt('postMode', 'any', postMode === 'any', 'Postingan atau reel apa saja', 'Semua postingan, termasuk yang akan datang')}
</section>

<section class="step"><h3><i>2</i>Dan komentarnya berisi</h3>
${toggleOpt('keywordMode', 'specific', keywordMode === 'specific', 'Kata kunci tertentu', 'Huruf besar/kecil tidak berpengaruh',
    `<div class="fld"><input type="text" id="kw-in" placeholder="Ketik kata kunci lalu Enter"><input type="hidden" name="keywords" id="kw" value="${esc((a.keywords ?? []).join(', '))}"></div>
<div class="chips" id="kw-chips"></div><div class="muted" style="font-size:11px;margin-top:10px">Saran:</div>
<div class="chips">${SUGGESTED_KEYWORDS.map((k) => `<span class="chip" data-sug="${esc(k)}">${esc(k)}</span>`).join('')}</div>
<div class="count"><span id="kw-n">0</span>/${MAX_KEYWORDS} kata kunci</div>`)}
<div class="or">ATAU</div>
${toggleOpt('keywordMode', 'any', keywordMode === 'any', 'Kata apa saja', 'Semua komentar memicu DM')}
<div style="margin-top:14px">${toggleOpt('publicReply', '1', a.publicReply !== false, 'Balas komentarnya di postingan', 'Balasan publik sebelum DM, dipilih acak',
    `<div class="fld"><label>Kalimat balasan (satu per baris, maks ${MAX_REPLY_LINES}, dipilih acak)</label><textarea name="replyLines" id="replyLines">${esc((a.replyLines ?? ['Sudah dikirim ke DM 📩', 'Cek DM ya ✨', 'Meluncur ke DM 🙌']).join('\n'))}</textarea></div>`, 'checkbox')}</div>
</section>

<section class="step"><h3><i>3</i>Opsional, mereka akan dapat</h3>
${toggleOpt('stepType', 'opening', stepType === 'opening', 'DM pembuka', 'Pesan dengan tombol sebelum konten utama',
    `<div class="fld"><label>Pesan</label><textarea name="stepText_opening" data-pv>${esc(stepText('opening'))}</textarea></div>
<div class="fld"><label>Tulisan tombol (maks 20)</label><input type="text" name="stepLabel_opening" maxlength="20" value="${esc(stepLabel('opening'))}" data-pv></div>`)}
<div class="or">ATAU</div>
${toggleOpt('stepType', 'follow', stepType === 'follow', 'DM minta follow dulu', 'Link dikirim setelah mereka follow @promptedsite',
    `<div class="fld"><label>Pesan</label><textarea name="stepText_follow" data-pv>${esc(stepText('follow'))}</textarea></div>
<div class="fld"><label>Tulisan tombol setelah follow (maks 20)</label><input type="text" name="stepLabel_follow" maxlength="20" value="${esc(stepLabel('follow'))}" data-pv></div>
<div class="fld"><label>Pesan kalau ternyata belum follow (kosongkan = pesan bawaan)</label><textarea name="stepRetry_follow">${esc((stepType === 'follow' && a.step?.retryText) || '')}</textarea></div>
<div class="fld"><label>Link profil untuk tombol "Lihat profil"</label><input type="url" name="profileUrl_follow" value="${esc((stepType === 'follow' && a.step?.profileUrl) || 'https://instagram.com/promptedsite')}"></div>`)}
<div class="or">ATAU</div>
${toggleOpt('stepType', 'ask', stepType === 'ask', 'Ajak follow (tanpa syarat)', 'Ajakan follow dikirim bersama link dalam satu DM, plus tombol Follow',
    `<div class="fld"><label>Ajakan follow (tampil di atas isi DM)</label><textarea name="stepText_ask" data-pv>${esc(stepText('ask'))}</textarea></div>
<div class="fld"><label>Tulisan tombol follow (maks 20)</label><input type="text" name="stepLabel_ask" maxlength="20" value="${esc(stepLabel('ask'))}" data-pv></div>
<div class="fld"><label>Link profil untuk tombol follow</label><input type="url" name="profileUrl_ask" value="${esc((stepType === 'ask' && a.step?.profileUrl) || 'https://instagram.com/promptedsite')}"></div>
<p class="muted" style="font-size:12px;margin:8px 0 0">Tidak perlu tombol ditekan, jadi tetap jalan walau app Meta belum lolos App Review. Tombol follow hanya muncul kalau link kurang dari 3.</p>`)}
<div class="or">ATAU</div>
${toggleOpt('stepType', 'email', stepType === 'email', 'DM minta email', 'Kumpulkan email untuk mailing list',
    `<div class="fld"><label>Pesan</label><textarea name="stepText_email" data-pv>${esc(stepText('email'))}</textarea></div>
<p class="muted" style="font-size:12px;margin:8px 0 0">Email yang dibalas tersimpan di menu Kontak. Kalau balasannya bukan email, bot minta sekali lagi lalu berhenti.</p>`)}
</section>

<section class="step"><h3><i>4</i>Dan mereka dapat DM berisi</h3>
<div class="fld"><select id="tpl"><option value="">📄 Gunakan template…</option>${DM_TEMPLATES.map(([n, t]) => `<option value="${esc(t)}">${esc(n)}</option>`).join('')}</select></div>
<div class="fld"><textarea name="dmText" id="dmText" maxlength="${MAX_DM}" placeholder="Tulis pesan di sini…">${esc(a.dmText ?? '')}</textarea>
<div class="count"><span id="dm-n">0</span>/${MAX_DM} karakter</div></div>
<div id="links">${linkRows}</div>
<button type="button" id="addLink" style="width:100%">+ Tambah link</button>
<p class="muted" style="font-size:12px;margin:6px 0 0">Link dikirim sebagai tombol di bawah pesan (maks ${MAX_LINKS}). Klik tiap link dihitung.</p>
<details class="adv" style="margin-top:14px"><summary>Pengaturan lanjutan</summary>
${toggleOpt('oncePerUser', '1', a.oncePerUser, 'Kirim hanya sekali per orang', 'Orang yang komen berkali-kali tetap dapat satu DM', '', 'checkbox')}
<div style="height:8px"></div>
${toggleOpt('dmTrigger', '1', a.dmTrigger, 'Juga aktif lewat DM', 'Orang yang mengirim kata kunci lewat DM juga dapat alur ini', '', 'checkbox')}
<div class="fld" style="margin-top:12px"><label>Bahasa balasan sistem</label><select name="lang"><option value="id" ${a.lang !== 'en' ? 'selected' : ''}>Bahasa Indonesia</option><option value="en" ${a.lang === 'en' ? 'selected' : ''}>English</option></select>
<div class="muted" style="font-size:12px;margin-top:4px">Untuk balasan otomatis singkat seperti "itu bukan email" dan tombol "Lihat profil". Samakan dengan bahasa pesan DM Anda.</div></div>
</details></section>
${isNew ? '' : `<div class="row" style="justify-content:space-between"><button form="rewindForm" class="sm">⟲ Rewind: proses komentar 7 hari terakhir</button>
<button form="delForm" class="sm danger">Hapus automasi</button></div>`}
</div></div></form>
${isNew ? '' : `<form id="rewindForm" method="post" action="/admin/automations/${esc(a.id)}/rewind" onsubmit="return confirm('Komentar 7 hari terakhir yang cocok akan masuk antrean dan dikirimi DM (tanpa balasan publik). Lanjut?')"></form>
<form id="delForm" method="post" action="/admin/automations/${esc(a.id)}/delete" onsubmit="return confirm('Hapus automasi ini? Riwayatnya tetap tersimpan.')"></form>`}
<script>
(function(){
var POSTS=${postsJson},P=${prof},MAXK=${MAX_KEYWORDS};
var f=document.getElementById('ed'),pv=document.getElementById('pv'),tab='post';
function q(s){return f.querySelector(s)}function v(n){var e=f.querySelector('[name="'+n+'"]:checked');return e?e.value:''}
function t(n){var e=f.querySelector('[name="'+n+'"]');return e?e.value:''}
function h(s){return String(s||'').replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
var av=P.pic?'<img class="avatar" src="'+h(P.pic)+'">':'<div class="avatar"></div>';
var kw=t('keywords').split(',').map(function(s){return s.trim()}).filter(Boolean);
function syncOpts(){f.querySelectorAll('[data-opt]').forEach(function(o){var i=o.querySelector('.sw');o.classList.toggle('on',i.checked)})}
// Radios that can be switched off again (step 3 is optional).
var last=v('stepType');
f.querySelectorAll('[name=stepType]').forEach(function(r){r.addEventListener('click',function(){if(last===r.value){r.checked=false;last=''}else last=r.value;syncOpts();render()})});
function drawKw(){var box=document.getElementById('kw-chips');if(!box)return;box.innerHTML=kw.map(function(k,i){return '<span class="chip k" data-i="'+i+'">'+h(k)+'<b>×</b></span>'}).join('');
document.getElementById('kw').value=kw.join(', ');document.getElementById('kw-n').textContent=kw.length;render()}
function addKw(s){s=s.trim().replace(/,/g,'');if(!s||kw.length>=MAXK||kw.some(function(k){return k.toLowerCase()===s.toLowerCase()}))return;kw.push(s);drawKw()}
var kin=document.getElementById('kw-in');if(kin){kin.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===','){e.preventDefault();addKw(kin.value);kin.value=''}});
kin.addEventListener('blur',function(){if(kin.value){addKw(kin.value);kin.value=''}})}
document.addEventListener('click',function(e){var c=e.target.closest('.chip.k');if(c){kw.splice(+c.dataset.i,1);drawKw()}var s=e.target.closest('[data-sug]');if(s)addKw(s.dataset.sug)});
var more=document.getElementById('more');if(more)more.onclick=function(){document.getElementById('pgrid').classList.add('all');more.remove()};
var LINKTPL=${linkTpl};
function renumber(){var rows=document.querySelectorAll('#links .lrow');rows.forEach(function(r,i){r.querySelector('b').textContent='Link '+(i+1)});document.getElementById('addLink').style.display=rows.length>=${MAX_LINKS}?'none':''}
document.getElementById('addLink').onclick=function(){var d=document.createElement('div');d.innerHTML=LINKTPL;document.getElementById('links').appendChild(d.firstElementChild);renumber();render();var u=document.querySelectorAll('#links [name=linkUrl]');u[u.length-1].focus()};
document.getElementById('links').addEventListener('click',function(e){if(e.target.closest('[data-rmlink]')){e.target.closest('.lrow').remove();renumber();render()}});renumber();
document.getElementById('tpl').onchange=function(){if(this.value){document.getElementById('dmText').value=this.value;this.value='';render()}};
document.querySelectorAll('#pv-tabs button').forEach(function(b){b.onclick=function(){tab=b.dataset.t;render()}});
f.addEventListener('focusin',function(e){var n=e.target.name||e.target.id||'';if(/dmText|step|link|profile/.test(n))tab='dm';else if(/replyLines|kw/.test(n))tab='comments';else if(/mediaIds/.test(n))tab='post';render()});
f.addEventListener('input',render);f.addEventListener('change',function(){syncOpts();render()});
function selPosts(){return Array.prototype.map.call(f.querySelectorAll('[name=mediaIds]:checked'),function(i){return POSTS.find(function(p){return p.id===i.value})}).filter(Boolean)}
function render(){
document.querySelectorAll('#pv-tabs button').forEach(function(b){b.classList.toggle('on',b.dataset.t===tab)});
document.getElementById('dm-n').textContent=t('dmText').length;
var head=document.getElementById('pv-head'),o='';
var word=v('keywordMode')==='specific'&&kw.length?kw[0]:'keren banget!';
if(tab==='post'){head.innerHTML='‹ <span style="margin:auto">Postingan</span>';var m=v('postMode'),sp=selPosts();
 if(m==='specific'&&sp.length)o='<div class="ph-post">'+(sp[0].thumb?'<img src="'+h(sp[0].thumb)+'">':'')+'<p>'+h(sp[0].caption)+'</p>'+(sp.length>1?'<p style="color:#aaa">+'+(sp.length-1)+' postingan lain</p>':'')+'</div>';
 else if(m==='next')o='<div class="ph-empty">Postingan berikutnya yang Anda terbitkan akan memakai automasi ini.</div>';
 else if(m==='any')o='<div class="ph-grid">'+POSTS.slice(0,9).map(function(p){return p.thumb?'<img src="'+h(p.thumb)+'">':'<div></div>'}).join('')+'</div><p style="color:#aaa;text-align:center">Semua postingan &amp; reel</p>';
 else o='<div class="ph-empty">Anda belum memilih postingan atau reel</div>';}
else if(tab==='comments'){head.innerHTML='<span style="margin:auto">Komentar</span>';
 o='<div class="cm"><div class="avatar"></div><div><b>pengikut</b>'+h(word)+'<div style="color:#888;font-size:10px">baru saja · Balas</div></div></div>';
 if(v('publicReply')){var l=t('replyLines').split('\\n').filter(Boolean);o+='<div class="cm reply">'+av+'<div><b>'+h(P.username)+'</b>'+h(l[0]||'')+'</div></div>'}
 else o+='<p style="color:#888;margin-top:20px;text-align:center">Tanpa balasan publik</p>';}
else{head.innerHTML=av+' '+h(P.username);var st=v('stepType');
 var lk=Array.prototype.map.call(f.querySelectorAll('#links .lrow'),function(r){return {t:r.querySelector('[name=linkTitle]').value||'Buka link',u:r.querySelector('[name=linkUrl]').value}}).filter(function(x){return x.u});
 o='<div class="tap">Pesan dari komentar kamu</div>';
 if(st==='opening'||st==='follow'){o+='<div class="bub bot">'+h(t('stepText_'+st))+(st==='follow'&&t('profileUrl_follow')?'<span class="b">'+(t('lang')==='en'?'Visit profile':'Lihat profil')+'</span>':'')+'<span class="b">'+h(t('stepLabel_'+st)||'Kirim')+'</span></div><div class="tap">kamu menekan tombol</div>'}
 if(st==='email'){o+='<div class="bub bot">'+h(t('stepText_email'))+'</div><div class="bub me">nama@gmail.com</div>'}
 var ask=st==='ask'&&t('stepText_ask')?h(t('stepText_ask'))+'<br><br>':'';
 var fb=st==='ask'&&t('profileUrl_ask')&&lk.length<3?'<span class="b">'+h(t('stepLabel_ask')||'Follow')+'</span>':'';
 o+='<div class="bub bot">'+ask+(h(t('dmText'))||'<i style="color:#888">Tulis pesan DM…</i>')+lk.map(function(x){return '<span class="b">'+h(x.t)+'</span>'}).join('')+fb+'</div>';}
pv.innerHTML=o}
drawKw();syncOpts();render();
})();
</script>`;
  return layout(isNew ? 'Automasi baru' : a.name, `<style>${EDITOR_CSS}</style>${body}`, { tab: '/automations', live, liveAt, profile });
}

// Builds the raw automation from the editor form (validated afterwards by normalizeAutomation).
export function automationFromForm(f, now = Date.now()) {
  const val = (k) => (f.get(k) ?? '').toString();
  const on = (k) => f.get(k) === '1';
  const stepType = ['opening', 'follow', 'ask', 'email'].includes(val('stepType')) ? val('stepType') : 'none';
  const postMode = ['specific', 'next', 'any'].includes(val('postMode')) ? val('postMode') : 'any';
  // The post grid is always in the form; its ticks only count for "specific".
  const mediaIds = postMode === 'specific' ? f.getAll('mediaIds').map(String).filter(Boolean) : [];
  const posts = mediaIds.map((id) => {
    try {
      return { id, ...JSON.parse(val(`post_${id}`) || '{}') };
    } catch {
      return { id };
    }
  });
  const slug = () =>
    `${(val('name').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'auto')}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: val('id') || slug(),
    name: val('name'),
    status: val('intent') === 'live' ? 'live' : 'draft',
    postMode,
    mediaIds,
    posts,
    keywordMode: val('keywordMode') === 'any' ? 'any' : 'specific',
    keywords: val('keywords').split(',').map((s) => s.trim()).filter(Boolean),
    publicReply: on('publicReply'),
    replyLines: val('replyLines').split('\n').map((s) => s.trim()).filter(Boolean),
    step: { type: stepType, text: val(`stepText_${stepType}`), buttonLabel: val(`stepLabel_${stepType}`), profileUrl: val(`profileUrl_${stepType}`) || null, retryText: stepType === 'follow' ? val('stepRetry_follow') : '' },
    dmText: val('dmText'),
    links: f.getAll('linkUrl').map((url, i) => ({ title: String(f.getAll('linkTitle')[i] ?? ''), url: String(url).trim() })).filter((l) => l.url),
    lang: val('lang') === 'en' ? 'en' : 'id',
    oncePerUser: on('oncePerUser'),
    dmTrigger: on('dmTrigger'),
    activeSince: val('activeSince') ? Number(val('activeSince')) : now,
  };
}
