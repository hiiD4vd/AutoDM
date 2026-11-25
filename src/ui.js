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

