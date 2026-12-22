import { action, call, el, openTelegram, placeBadge, showTime, tg, toast } from './lib.js';
import { showAdmin } from './admin.js';

const home = document.getElementById('home');
const adminPage = document.getElementById('admin');
const tabs = document.getElementById('tabs');

let clockSkew = 0; // server vaqti - telefon vaqti
let clockTarget = null;

const serverNow = () => Math.floor(Date.now() / 1000) + clockSkew;

// ---------- Qismlar ----------

function clockCard(label, target) {
  clockTarget = target;
  const cell = (id, name) => el('div', {}, el('b', { id: `c-${id}` }, '0'), el('span', {}, name));
  return el('section', { class: 'card' },
    el('h2', {}, label),
    el('div', { class: 'clock' }, cell('d', 'kun'), cell('h', 'soat'), cell('m', 'daqiqa'), cell('s', 'soniya')));
}

function drawClock() {
  if (clockTarget === null || !document.getElementById('c-d')) return;
  const left = Math.max(0, clockTarget - serverNow());
  const parts = { d: left / 86400, h: (left / 3600) % 24, m: (left / 60) % 60, s: left % 60 };
  for (const [id, value] of Object.entries(parts)) {
    document.getElementById(`c-${id}`).textContent = Math.floor(value);
  }
  if (left === 0) {
    clockTarget = null;
    setTimeout(load, 3000);
  }
}

const header = (c) => el('header', { class: 'head' },
  el('h1', {}, c.title), c.description && el('p', { class: 'muted' }, c.description));

const prizesCard = (prizes) => el('section', { class: 'card' },
  el('h2', {}, 'Mukofotlar'),
  el('ol', { class: 'list' }, prizes.map((p, i) => el('li', {},
    placeBadge(i + 1), el('span', { class: 'grow' }, p || `${i + 1}-o'rin`)))));

const winnersCard = (c) => el('section', { class: 'card' },
  el('h2', {}, "G'oliblar"),
  c.winners?.length
    ? el('ol', { class: 'list' }, c.winners.map((w) => el('li', {},
      placeBadge(w.place),
      el('span', { class: 'grow' }, w.name, w.prize && el('small', {}, w.prize)),
      el('span', { class: 'num' }, String(w.score)))))
    : el('p', { class: 'muted' }, "G'olib aniqlanmadi."));

const check = action(async () => {
  const s = await load(true);
  if (s?.contest?.status !== 'active') return;
  if (s.subscribed) tg?.HapticFeedback?.notificationOccurred('success');
  else toast(s.unknown ? "Hozir tekshirib bo'lmadi. Birozdan keyin urinib ko'ring." : 'Obuna hali tasdiqlanmadi.');
});

function gateCard(channels) {
  return el('section', { class: 'card' },
    el('h2', {}, "Avval kanallarga obuna bo'ling"),
    el('p', { class: 'muted' }, 'Shundan keyin taklif havolangiz ochiladi.'),
    el('ul', { class: 'list' }, channels.map((c) => el('li', {},
      el('span', { class: 'grow' }, c.title),
      c.url && el('button', { type: 'button', class: 'quiet small', onclick: () => openTelegram(c.url) }, 'Ochish')))),
    el('button', { type: 'button', class: 'wide', style: 'margin-top:12px', onclick: check }, 'Obunani tekshirish'));
}

async function copyLink(link) {
  try {
    await navigator.clipboard.writeText(link);
    toast('Havola nusxalandi');
  } catch {
    toast("Nusxalab bo'lmadi. Havolani bosib turib nusxalang.");
  }
}

function resultCard(s) {
  const share = `https://t.me/share/url?url=${encodeURIComponent(s.link)}&text=${encodeURIComponent(s.contest.title)}`;
  return el('section', { class: 'card' },
    el('div', { class: 'score' },
      el('div', {}, el('b', {}, s.me.rank ? String(s.me.rank) : '–'), el('span', {}, "o'rningiz")),
      el('div', {}, el('b', {}, String(s.me.score)), el('span', {}, "taklif qilgan do'stlaringiz"))),
    s.me.banned && el('p', { class: 'muted', style: 'margin-top:12px' }, 'Admin sizni reytingdan chetlatgan.'),
    el('p', { class: 'link' }, s.link),
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'quiet', onclick: () => copyLink(s.link) }, 'Nusxalash'),
      el('button', { type: 'button', onclick: () => openTelegram(share) }, 'Ulashish')),
    el('p', { class: 'muted', style: 'margin-top:12px' },
      "Do'stingiz hamma kanalga obuna bo'lganda ball yoziladi. Chiqib ketsa olib tashlanadi, qaytsa tiklanadi."));
}

const topCard = (s) => el('section', { class: 'card' },
  el('h2', {}, 'TOP 10'),
  s.top.length
    ? el('ol', { class: 'list' }, s.top.map((u, i) => el('li', { class: u.me && 'mine' },
      placeBadge(i + 1),
      el('span', { class: 'grow' }, u.me ? `${u.name} (siz)` : u.name),
      el('span', { class: 'num' }, String(u.score)))))
    : el('p', { class: 'muted' }, "Hali hech kim do'st taklif qilmadi."),
  el('p', { class: 'muted', style: 'margin-top:12px' }, `Ishtirokchilar: ${s.participants}`));

// ---------- Ekran ----------

function render(s) {
  clockTarget = null;
  const c = s.contest;
  if (!c) {
    home.replaceChildren(...(s.last
      ? [header(s.last), el('p', { class: 'muted', style: 'padding:0 4px' }, `${showTime(s.last.endsAt)} da yakunlandi`), winnersCard(s.last)]
      : [el('header', { class: 'head' }, el('h1', {}, "Hozir konkurs yo'q"),
        el('p', { class: 'muted' }, "Yangisi boshlanganda kanalda e'lon qilamiz."))]));
    return;
  }
  if (c.status === 'scheduled') {
    home.replaceChildren(header(c), clockCard('Boshlanishiga qoldi', c.startsAt), prizesCard(c.prizes));
  } else if (c.status === 'active' && 'subscribed' in s) {
    home.replaceChildren(header(c),
      s.subscribed ? resultCard(s) : gateCard(s.channels),
      clockCard('Tugashiga qoldi', c.endsAt), topCard(s), prizesCard(c.prizes));
  } else {
    home.replaceChildren(header(c), el('section', { class: 'card' },
      el('h2', {}, "G'oliblar aniqlanmoqda"),
      el('p', { class: 'muted' }, 'Obunalar qayta tekshirilyapti. Natija kanalda va shu yerda chiqadi.')));
  }
  drawClock();
}

let lastJson = '';
async function load(force = false) {
  const s = await call('state', force === true ? { check: true } : {});
  clockSkew = s.now - Math.floor(Date.now() / 1000);
  tabs.hidden = !s.isAdmin;
  // Hech narsa o'zgarmagan bo'lsa ekran qayta chizilmaydi.
  const json = JSON.stringify({ ...s, now: 0 });
  if (json !== lastJson || clockTarget === null) render(s);
  lastJson = json;
  return s;
}

function openTab(name) {
  home.hidden = name !== 'home';
  adminPage.hidden = name !== 'admin';
  for (const b of tabs.children) b.setAttribute('aria-current', String(b.dataset.tab === name));
  if (name === 'admin') showAdmin(adminPage);
  else load().catch((e) => toast(e.message));
}
tabs.addEventListener('click', (e) => e.target.dataset.tab && openTab(e.target.dataset.tab));

async function boot() {
  try {
    const s = await load();
    openTabMark(s.isAdmin && location.hash.startsWith('#admin') ? 'admin' : 'home');
  } catch (e) {
    home.replaceChildren(el('header', { class: 'head' },
      el('h1', {}, "Ochib bo'lmadi"), el('p', { class: 'muted' }, e.message)),
    el('button', { type: 'button', class: 'wide', style: 'margin-top:16px', onclick: boot }, 'Qayta urinish'));
  }
}
function openTabMark(name) {
  if (name === 'admin') openTab('admin');
  else tabs.children[0].setAttribute('aria-current', 'true');
}

tg?.ready();
tg?.expand();
setInterval(drawClock, 1000);
setInterval(() => {
  if (!document.hidden && !home.hidden) load().catch(() => {});
}, 20000);
// Kanalga obuna bo'lib qaytganda darrov yangilanadi.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !home.hidden) load().catch(() => {});
});
boot();
