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

