const TASHKENT_OFFSET = 5 * 3600; // UTC+5, yozgi vaqt yo'q

export function now() {
  return Math.floor(Date.now() / 1000);
}

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// O'zbekcha tutuq belgilari: o' va g' uchun ‘, qolganiga ’. Botdan chiqadigan har bir matn shundan o'tadi.
export const typo = (text) => text.replace(/([oOgG])'/g, '$1‘').replace(/'/g, '’');

const pad = (n) => String(n).padStart(2, '0');

// 1767225600 -> "01.01.2026 05:00" (Toshkent vaqti)
export function formatTime(unix) {
  const d = new Date((unix + TASHKENT_OFFSET) * 1000);
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} `
    + `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

// "2026-01-01T05:00" (Toshkent vaqti) -> unix soniya, noto'g'ri bo'lsa null
export function parseLocalTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}:00Z`);
  return Number.isNaN(ms) ? null : ms / 1000 - TASHKENT_OFFSET;
}

// "ref_123" -> 123
export function parseRef(payload) {
  const m = /^ref_(\d{1,16})$/.exec(payload ?? '');
  return m ? Number(m[1]) : null;
}

export function isMemberStatus(member) {
  return ['creator', 'administrator', 'member'].includes(member.status)
    || (member.status === 'restricted' && member.is_member === true);
}
