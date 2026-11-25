// Validation for automations. One shape is used everywhere: the AUTOMATIONS env seed,
// rows in the D1 `automations` table and the /admin editor. Fails loudly on bad input
// instead of silently sending wrong DMs. Older v1/v2 shapes are upgraded on read.
//
// Shape (v3):
//   status        live | paused | draft      (only "live" is processed; enabled = status === 'live')
//   postMode      specific | next | any      (next = first post published after activeSince)
//   mediaIds      [] of post IDs             (specific: chosen posts; next: filled in automatically)
//   posts         [{id, thumb, caption}]     (display only, for the editor)
//   keywordMode   specific | any
//   step.type     none | opening | follow | ask | email  (what happens before the link: one of them, like CreatorFlow)
//                 ask = follow request in the same DM as the link + a "Follow" profile button (no gate, no tap needed)

export const MAX_KEYWORDS = 20;
export const MAX_DM = 1000;
export const STEP_TYPES = ['none', 'opening', 'follow', 'ask', 'email'];
export const MAX_LINKS = 3;        // Instagram button template: max 3 buttons
export const MAX_REPLY_LINES = 5;  // like CreatorFlow: up to 5 public reply variations
export const LANGS = ['id', 'en'];

const DEFAULT_TEXT = {
  opening: 'Hai! 👋 Tekan tombol di bawah dan linknya langsung aku kirim.',
  follow: 'Hai! 👋 Follow @promptedsite dulu ya, lalu tekan tombol di bawah untuk dapat linknya.',
  ask: 'Hai! 👋 Bantu kami dengan follow @promptedsite ya 🙏',
  email: 'Hai! 👋 Balas pesan ini dengan email kamu, nanti linknya langsung aku kirim.',
};
const DEFAULT_LABEL = { opening: 'Kirim linknya', follow: 'Sudah follow', ask: 'Follow @promptedsite', email: '', none: '' };

function str(v, fallback = '') {
  return typeof v === 'string' ? v.trim() : fallback;
}

function httpsUrl(value, field) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${field} harus URL lengkap, contoh https://contoh.com`);
  }
  if (url.protocol !== 'https:') throw new Error(`${field} harus diawali https://`);
  return url.toString();
}

function upgradeStep(a) {
  if (a.step && typeof a.step === 'object') return a.step;
  if (a.followGate?.enabled) return { type: 'follow', text: a.followGate.text, buttonLabel: a.followGate.label };
  if (a.button?.enabled) return { type: 'opening', text: a.button.openingText, buttonLabel: a.button.label };
  return { type: 'none' };
}

// Returns the normalized automation, or throws an Error with a message safe to show in /admin.
// Drafts are saved even when incomplete; everything else must be complete.
export function normalizeAutomation(a, where = 'automation') {
  if (!a || typeof a !== 'object') throw new Error(`${where} harus berupa object`);
  const id = str(a.id);
  if (!id || !/^[a-z0-9][a-z0-9_-]{0,40}$/i.test(id)) throw new Error(`${where}.id wajib: huruf/angka/-/_`);

  const status = ['live', 'paused', 'draft'].includes(a.status) ? a.status : a.enabled === false ? 'paused' : 'live';
  const strict = status !== 'draft';
  const need = (cond, message) => {
    if (strict && !cond) throw new Error(`${where}: ${message}`);
  };

  const activeSince = typeof a.activeSince === 'number' ? a.activeSince : Date.parse(a.activeSince);
  if (Number.isNaN(activeSince)) throw new Error(`${where}.activeSince harus tanggal ISO`);

  const rawKeywords = a.keywords ?? [];
  if (!Array.isArray(rawKeywords) || rawKeywords.some((k) => typeof k !== 'string')) {
    throw new Error(`${where}.keywords harus daftar teks`);
  }
  const keywords = [...new Set(rawKeywords.map((k) => k.trim()).filter(Boolean))];
  const keywordMode = a.keywordMode === 'any' || a.keywordMode === 'specific' ? a.keywordMode : keywords.length ? 'specific' : 'any';
  if (keywordMode === 'specific') need(keywords.length > 0, 'isi minimal satu kata kunci, atau pilih "kata apa saja"');
  if (keywords.length > MAX_KEYWORDS) throw new Error(`${where}: maksimal ${MAX_KEYWORDS} kata kunci`);

  const legacyMedia = a.mediaId ? [String(a.mediaId)] : [];
  const mediaIds = [...new Set((Array.isArray(a.mediaIds) ? a.mediaIds.map(String) : legacyMedia).filter(Boolean))];
  const postMode = ['specific', 'next', 'any'].includes(a.postMode) ? a.postMode : mediaIds.length ? 'specific' : 'any';
  if (postMode === 'specific') need(mediaIds.length > 0, 'pilih minimal satu postingan, atau pilih "semua postingan"');
  const posts = Array.isArray(a.posts)
    ? a.posts.filter((p) => p && mediaIds.includes(String(p.id))).map((p) => ({ id: String(p.id), thumb: str(p.thumb) || null, caption: str(p.caption).slice(0, 120) }))
    : [];

  const dmTrigger = a.dmTrigger === true;
  if (dmTrigger) need(keywordMode === 'specific' && keywords.length > 0, 'pemicu DM butuh kata kunci tertentu');

  const replyLines = (a.replyLines ?? ['Sent you a DM 📩']).map((l) => str(l)).filter(Boolean);
  if (replyLines.length > MAX_REPLY_LINES) throw new Error(`${where}: maksimal ${MAX_REPLY_LINES} variasi balasan komentar`);
  const publicReply = a.publicReply !== false;
  if (publicReply) need(replyLines.length > 0, 'isi minimal satu balasan komentar, atau matikan balasan publik');

  const rawStep = upgradeStep(a);
  const type = STEP_TYPES.includes(rawStep.type) ? rawStep.type : 'none';
  const step = {
    type,
    text: str(rawStep.text) || DEFAULT_TEXT[type] || '',
    buttonLabel: (str(rawStep.buttonLabel) || DEFAULT_LABEL[type] || '').slice(0, 20),
    // Follow-gate: a "visit profile" button next to the "I'm following" button.
    profileUrl: null,
  };
  // Follow-gate: what to say when the person tapped the button but does not follow yet.
  if (type === 'follow' && str(rawStep.retryText)) step.retryText = str(rawStep.retryText).slice(0, 640);
  if (type === 'follow' || type === 'ask') {
    const raw = str(rawStep.profileUrl) || 'https://instagram.com/promptedsite';
    try {
      step.profileUrl = httpsUrl(raw, `${where}: link profil`);
    } catch (err) {
      if (strict) throw err;
    }
  }

  const dmText = str(a.dmText);
  need(Boolean(dmText), 'isi pesan DM wajib diisi');
  if (dmText.length > MAX_DM) throw new Error(`${where}: isi pesan DM maksimal ${MAX_DM} karakter`);
  if (dmText.includes('[NAMA TEMPLATE]')) throw new Error(`${where}: ganti tulisan [NAMA TEMPLATE] di isi pesan DM dengan nama template kamu`);
  if (step.text.length > MAX_DM) throw new Error(`${where}: pesan langkah 3 maksimal ${MAX_DM} karakter`);

  // Links arrive as buttons under the DM (max 3). Older shapes had a single link + linkLabel.
  const rawLinks = Array.isArray(a.links) ? a.links : a.link ? [{ title: a.linkLabel, url: a.link }] : [];
  if (rawLinks.length > MAX_LINKS) throw new Error(`${where}: maksimal ${MAX_LINKS} link`);
  const links = [];
  for (const [i, l] of rawLinks.entries()) {
    if (!l || !str(l.url)) continue;
    try {
      links.push({ title: (str(l.title) || 'Buka link').slice(0, 20), url: httpsUrl(str(l.url), `${where}: link ${i + 1}`) });
    } catch (err) {
      if (strict) throw err;
    }
  }

  return {
    id,
    name: str(a.name) || id,
    status,
    enabled: status === 'live',
    postMode,
    mediaIds,
    posts,
    keywordMode,
    keywords: keywordMode === 'specific' ? keywords : [],
    commentTrigger: a.commentTrigger !== false,
    dmTrigger,
    publicReply,
    replyLines,
    step,
    dmText,
    links,
    // Kept for older code paths: the first link.
    link: links[0]?.url ?? null,
    linkLabel: links[0]?.title ?? 'Buka link',
    oncePerUser: a.oncePerUser === true,
    lang: LANGS.includes(a.lang) ? a.lang : 'id', // language of the bot's own short replies (e.g. "that's not an email")
    activeSince,
  };
}

export function parseAutomations(json) {
  let list;
  try {
    list = typeof json === 'string' ? JSON.parse(json) : json;
  } catch (e) {
    throw new Error(`AUTOMATIONS is not valid JSON: ${e.message}`);
  }
  if (!Array.isArray(list)) throw new Error('AUTOMATIONS must be a JSON array');
  const ids = new Set();
  return list.map((a, i) => {
    const n = normalizeAutomation(a, `AUTOMATIONS[${i}]`);
    if (ids.has(n.id)) throw new Error(`AUTOMATIONS[${i}].id "${n.id}" is duplicated`);
    ids.add(n.id);
    return n;
  });
}
