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

