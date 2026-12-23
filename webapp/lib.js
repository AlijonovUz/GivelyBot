export const tg = window.Telegram?.WebApp;

// Endpoint chaqiruvi. Xato bo'lsa Error tashlaydi, matni foydalanuvchiga ko'rsatishga tayyor.
export function call(name, input = {}) {
  return new Promise((resolve, reject) => {
    if (!tg?.Serverless) {
      reject(new Error("Ilovani Telegram ichida, yangilangan versiyada oching."));
      return;
    }
    tg.Serverless.call(name, input, (err, result) => {
      if (!err) resolve(result);
      else reject(new Error(err.type === 'ENDPOINT_ERROR' ? err.message : "Ulanib bo'lmadi. Qayta urinib ko'ring."));
    });
  });
}

// O'zbekcha tutuq belgilari: o' va g' uchun ‘, qolganiga ’.
const typo = (s) => s.replace(/([oOgG])'/g, '$1‘').replace(/'/g, '’');

const TEXT_ATTRS = new Set(['aria-label', 'placeholder']);

// el('button', { class: 'quiet', onclick }, 'Matn', bola)
// Matn faqat text node bo'lib qo'shiladi, shuning uchun ism ichidagi HTML ishlamaydi.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : TEXT_ATTRS.has(key) ? typo(value) : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false)
    .map((c) => (typeof c === 'string' ? typo(c) : c)));
  return node;
}

let toastTimer;
export function toast(text) {
  const box = document.getElementById('toast');
  box.textContent = typo(/[.!?…]$/.test(text) ? text : `${text}.`);
  box.classList.add('show-toast');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show-toast'), Math.max(3000, text.length * 60));
}

// Tugmani so'rov tugaguncha o'chirib turadi va xatoni ko'rsatadi.
export function action(fn) {
  return async (event) => {
    event.preventDefault();
    const button = event.submitter ?? event.currentTarget;
    button.disabled = true;
    try {
      await fn(event);
    } catch (e) {
      toast(e.message);
      tg?.HapticFeedback?.notificationOccurred('error');
    } finally {
      button.disabled = false;
    }
  };
}

export function confirmDialog(text) {
  return new Promise((resolve) => {
    if (tg?.showConfirm) tg.showConfirm(text, resolve);
    else resolve(window.confirm(text));
  });
}

export function openTelegram(url) {
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}

// Reklama banneri. Reklama ekani doim yozilib turadi.
export const adBanner = (ad, onOpen) => el('section', { class: 'ad' },
  el('img', { src: 'img/coin.webp', alt: '' }),
  el('span', { class: 'ad-label' }, 'Reklama'),
  el('p', {}, ad.text),
  ad.buttonUrl && el('button', { type: 'button', class: 'small', onclick: () => { onOpen?.(); openLink(ad.buttonUrl); } }, ad.buttonText || 'Batafsil'));

function openLink(url) {
  if (/^https:\/\/t\.me\//.test(url) || !tg?.openLink) openTelegram(url);
  else tg.openLink(url);
}

// Matndagi https://..., t.me/... va @username bosiladigan havola bo'ladi. Natija el() uchun bo'laklar ro'yxati.
const LINK = /(https?:\/\/[^\s<>"“”]+|(?<![\w/.@])t\.me\/[^\s<>"“”]+|(?<![\w/.@])@[A-Za-z]\w{3,31})/;
export function linkify(text) {
  return text.split(LINK).flatMap((part, i) => {
    if (i % 2 === 0) return part;
    const label = part.replace(/[.,!?:;)'’]+$/, ''); // gap oxiridagi belgi havolaga kirmaydi
    const url = label.startsWith('@') ? `https://t.me/${label.slice(1)}` : label.startsWith('t.me/') ? `https://${label}` : label;
    const link = el('a', { href: url, rel: 'noopener', onclick: (e) => { e.preventDefault(); openLink(url); } });
    link.textContent = label.replace(/^https?:\/\/(www\.)?/, ''); // qisqa ko'rinsa, qatorga sig'adi
    return [link, part.slice(label.length)];
  });
}

const tashkent = (unix) => new Date((unix + 5 * 3600) * 1000).toISOString();
// Toshkent vaqti: "2027-01-01T10:00" (input uchun) va "01.01.2027 10:00" (ko'rsatish uchun)
export const toInput = (unix) => tashkent(unix).slice(0, 16);
export function showTime(unix) {
  const [date, time] = toInput(unix).split('T');
  return `${date.split('-').reverse().join('.')} ${time}`;
}

// Faqat shu fayldagi o'zgarmas SVG'lar uchun. Foydalanuvchi matni bu yerga tushmaydi.
function svg(markup) {
  const box = document.createElement('template');
  box.innerHTML = markup;
  return box.content.firstElementChild;
}

const ICONS = {
  send: '<path d="M21 3 10.5 13.5M21 3l-6.500 18-4-7.500L3 9.500z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.500"/><path d="M5 15h-.500A1.500 1.500 0 0 1 3 13.500v-9A1.500 1.500 0 0 1 4.500 3h9A1.500 1.500 0 0 1 15 4.500V5"/>',
  check: '<path d="m4.500 12.500 5 5 10-11"/>',
  cup: '<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 15v3M8.500 20.500h7"/>',
  users: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.600 3.500 5.500"/>',
  channel: '<path d="M4 10v4a1 1 0 0 0 1 1h3l8 4V5L8 9H5a1 1 0 0 0-1 1zM19 9.500a4 4 0 0 1 0 5"/>',
  history: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
  megaphone: '<path d="M12 20.500a8.500 8.500 0 1 0-7.600-4.700L3.500 20.500l4.700-.900a8.500 8.500 0 0 0 3.800.900zM8.500 10.500h7M8.500 14h4.500"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m20 20-4.300-4.300"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="3.500"/><path d="M3.500 10h17M8 2.800v4M16 2.800v4"/>',
  minus: '<path d="M5 12h14"/>',
};
export const icon = (name) => svg('<svg class="icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
  + `stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`);

// ---------- Profil rasmlari ----------

// Rasmi yo'q odam uchun chizilgan odamcha: fon 1, fon 2, soch, kiyim.
const PEOPLE = [
  ['#ffd0a8', '#ff9d6e', '#4a2c1d', '#2f5bff'], ['#a8d4ff', '#5b9dff', '#1d1a1a', '#ff5a3c'],
  ['#dcc4ff', '#a37bff', '#6b3a22', '#1b1d3f'], ['#b6f0d2', '#54c796', '#2b2320', '#ffb01e'],
  ['#ffe49a', '#ffc13d', '#3a1d14', '#0d8a72'], ['#ffc4d8', '#ff7fa8', '#241a17', '#3a44d8'],
];
let gradients = 0;
function person(id) {
  const n = Number(id) % PEOPLE.length || 0; // bir odamda doim bir xil odamcha
  const [a, b, hair, shirt] = PEOPLE[n];
  // Har nusxaga alohida id: bir xil id yashirin sahifadagi gradientga ulanib, fonni yo'qotadi.
  const fill = `person${gradients++}`;
  return svg(`<svg viewBox="0 0 44 44"><defs><linearGradient id="${fill}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/>`
    + `<stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="44" height="44" fill="url(#${fill})"/>`
    + `<ellipse cx="22" cy="44" rx="16" ry="13" fill="${shirt}"/><circle cx="22" cy="19" r="10" fill="${hair}"/>`
    + '<ellipse cx="22" cy="21.500" rx="7.500" ry="8.500" fill="#edbf9c"/></svg>');
}

const photos = new Map(); // id -> rasm manzili yoki null (rasmi yo'q)

// Rasm ochilmasa, o'rniga zaxira ko'rinish (odamcha yoki harf) qaytadi.
const picture = (url, spare) => el('img', { src: url, alt: '', onerror: (e) => e.target.replaceWith(...spare) });

export function face(id, { own = false, off = false } = {}) {
  const url = photos.get(id) || (own ? tg?.initDataUnsafe?.user?.photo_url : null);
  return el('span', { class: off ? 'face off' : 'face', 'data-face': id, 'aria-hidden': 'true' }, url ? picture(url, [person(id)]) : person(id));
}

// load(ids) -> [{ key, photo }]. Har bir odam bir marta so'raladi, ekran rasmni kutib turmaydi.
export async function loadPhotos(ids, load) {
  const wanted = ids.filter((id) => !photos.has(id));
  for (const id of wanted) photos.set(id, null);
  for (let i = 0; i < wanted.length; i += 10) {
    const part = wanted.slice(i, i + 10);
    try {
      for (const { key, photo } of await load(part)) {
        photos.set(key, photo);
        if (!photo) continue;
        for (const node of document.querySelectorAll(`[data-face="${key}"]`)) node.replaceChildren(picture(photo, [...node.childNodes]));
      }
    } catch {
      for (const id of part) photos.delete(id); // keyingi safar qayta urinadi
    }
  }
}

// Kanal belgisi: rasmi, bo'lmasa nomining bosh harfi. Rangi nomidan kelib chiqadi, hamma joyda bir xil.
export function tile(id, title) {
  const letter = [...title.trim()][0]?.toUpperCase() ?? '?';
  const color = [...title].reduce((sum, c) => sum + c.codePointAt(0), 0) % 4;
  const url = photos.get(id);
  return el('span', { class: `tile c${color}`, 'data-face': id, 'aria-hidden': 'true' }, url ? picture(url, [letter]) : letter);
}
export const badge = (n) => el('span', { class: `badge p${n}`, 'aria-hidden': 'true' }, String(n));

// Telegram sarlavhasi va fonini ilova rangiga moslaydi.
export function applyTheme() {
  try {
    tg?.setHeaderColor?.('#0b0d26');
    tg?.setBackgroundColor?.('#0b0d26');
    tg?.setBottomBarColor?.('#0b0d26');
  } catch { /* eski Telegram versiyasi */ }
}
