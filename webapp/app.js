import {
  action, adBanner, applyTheme, badge, call, el, face, icon, linkify, loadPhotos, openTelegram, showTime, tg, tile, toast,
} from './lib.js';
import { showAdmin } from './admin.js';

const home = document.getElementById('home');
const adminPage = document.getElementById('admin');
const tabs = document.getElementById('tabs');

let clockSkew = 0; // server vaqti - telefon vaqti
let clockTarget = null;
let showAll = false; // TOP 10 to'liq ochilganmi
let last = null; // oxirgi holat

const serverNow = () => Math.floor(Date.now() / 1000) + clockSkew;

// ---------- Vaqt ----------

function chipClock(target) {
  clockTarget = target;
  return el('span', { class: 'chip', id: 'clock' });
}

function bigClock(target) {
  clockTarget = target;
  const cell = (id, name) => el('div', {}, el('b', { id: `c-${id}` }, '0'), el('span', {}, name));
  return el('div', { class: 'count' }, cell('d', 'kun'), cell('h', 'soat'), cell('m', 'daqiqa'), cell('s', 'soniya'));
}

// Ikkita eng katta birlik yetadi: "2 kun 10 soat", "3 soat 5 daqiqa", "12 daqiqa", "40 soniya".
const timeLeft = ({ d, h, m, s }) => {
  const parts = [[d, 'kun'], [h, 'soat'], [m, 'daqiqa']].filter(([n]) => n > 0);
  const shown = d ? parts.filter(([, name]) => name !== 'daqiqa') : parts;
  return shown.length ? shown.map(([n, name]) => `${n} ${name}`).join(' ') : `${s} soniya`;
};

function drawClock() {
  if (clockTarget === null) return;
  const left = Math.max(0, clockTarget - serverNow());
  const t = { d: Math.floor(left / 86400), h: Math.floor(left / 3600) % 24, m: Math.floor(left / 60) % 60, s: left % 60 };
  const chip = document.getElementById('clock');
  if (chip) chip.textContent = `${timeLeft(t)} qoldi`;
  for (const id of Object.keys(t)) {
    const node = document.getElementById(`c-${id}`);
    if (node) node.textContent = t[id];
  }
  if (left === 0) {
    clockTarget = null;
    waitForChange(last?.contest?.status);
  }
}

// Vaqt tugaganda holat o'zgarguncha tez-tez so'raydi, keyin odatdagi 20 soniyalik yangilanish qoladi.
function waitForChange(status, tries = 5) {
  const title = document.getElementById('count-title');
  if (title) title.textContent = 'Boshlanmoqda…';
  setTimeout(async () => {
    await load().catch(() => {});
    if (tries > 1 && last?.contest?.status === status) waitForChange(status, tries - 1);
  }, 2000);
}

// ---------- Sahna ----------

const COINS = ['a', 'b', 'c'];

function stage({ top, chip, image = 'gift', title, note }) {
  const size = title.length > 34 ? 'long' : title.length > 17 ? 'mid' : null;
  return el('header', { class: 'stage' },
    COINS.map((c) => el('img', { class: `coin ${c}`, src: 'img/coin.webp', alt: '' })),
    el('div', { class: 'stage-top' }, el('span', {}, top ?? ''), chip),
    el('img', { class: 'prize', src: `img/${image}.webp`, alt: '' }),
    el('h1', { class: size }, title),
    note && el('p', {}, note));
}

// Sovrin nomi bosh sarlavha bo'ladi. Admin yozmagan bo'lsa, konkurs nomi chiqadi.
const prizeStage = (c, chip) => (c.prizes[0]
  ? stage({ top: c.title, chip, title: c.prizes[0], note: `1-o'rin sovrini${c.minimums[0] ? `, kamida ${c.minimums[0]} ta do'st` : ''}` })
  : stage({ chip, title: c.title }));

// ---------- Reyting ----------

const racer = ({ kind, left, name, note, score }) => el('li', { class: kind ? `racer ${kind}` : 'racer' },
  left, el('span', { class: 'grow' }, el('b', {}, name), note && el('small', {}, note)),
  score !== undefined && el('span', { class: 'num' }, String(score)));

const SHORT = 5;

// Shartsiz konkurs va yakun ro'yxati. top: [{ key, name, score, me, award, next }], award - tegadigan sovrin o'rni. me: reytingdan tashqaridagi odam uchun alohida qator.
// Yakunda (final) top - g'oliblar, ularda award o'rniga place.
function racers(top, { prizes }, me = null, final = false) {
  // Sovrinli o'rinda sovrin nomi, qolganlarda sovringacha qolgan masofa turadi.
  const note = ({ award, next }) => (award
    ? prizes[award - 1] || "Sovrinli o'rin" : next && `${next.place}-o'ringacha ${next.need} ta do'st`);

  const rows = top.map((u, i) => ({
    mine: u.me,
    kind: u.me && !final ? 'me' : final || u.award ? 'gold' : null,
    left: face(u.key, { own: u.me }),
    name: `${final ? u.place : i + 1}. ${u.me ? 'Siz' : u.name}`,
    note: final ? u.prize || "Sovrinli o'rin" : note(u),
    score: u.score,
  }));
  // Egasi yo'q sovrinlar ham ko'rinsin.
  for (let i = top.length; !final && i < Math.min(prizes.length, SHORT); i++) {
    rows.push({ kind: 'free', left: badge(i + 1), name: prizes[i] || `${i + 1}-o'rin`, note: "Hali egasi yo'q." });
  }
  if (me && !top.some((u) => u.me)) {
    rows.push({
      mine: true,
      kind: 'me',
      left: face('me', { own: true }),
      name: me.rank ? `${me.rank}. Siz` : 'Siz',
      note: me.rank ? note(me) : "1 ta do'st bilan reytingga chiqasiz.",
      score: me.score,
    });
  }
  if (!rows.length) return null;

  // Reyting to'lmagan bo'lsa, nega qisqa ekani ko'rinib tursin.
  const free = 10 - top.length;
  const title = !final && el('div', { class: 'racers-head' }, el('h2', {}, 'TOP 10'),
    el('span', { class: 'muted' }, free > 0 ? `${free} ta o'rin bo'sh` : ''));
  const hint = !final && free > 0
    && el('p', { class: 'muted', style: 'text-align:center' }, "Kamida 1 ta do'st taklif qilganlar shu yerda chiqadi.");

  const mine = rows.findIndex((r) => r.mine);
  const long = !final && rows.filter((r) => r.kind !== 'free').length > SHORT;
  const cut = long && !showAll;
  const visible = !cut ? rows : mine >= SHORT ? [...rows.slice(0, SHORT - 1), rows[mine]] : rows.slice(0, SHORT);
  return [
    title,
    el('ol', { class: 'racers' }, visible.map(racer)),
    hint,
    long && el('button', {
      type: 'button', class: 'plain', 'aria-expanded': String(showAll), onclick: () => { showAll = !showAll; render(last); },
    }, showAll ? "Qisqa ko'rinish" : "TOP 10 ni ko'rish"),
  ];
}

// O'rinlarda shart bor konkurs: o'rin raqami faqat shartini bajargan odamga beriladi.
// Yuqorida sovrinli o'rinlar (egasi bilan yoki bo'sh), pastda qolganlar raqamsiz.
const hasRules = (c) => c.minimums.some(Boolean);

function board(top, { prizes, minimums }, me = null) {
  const holders = new Map(top.filter((u) => u.award).map((u) => [u.award, u]));
  const slots = prizes.map((prize, i) => {
    const u = holders.get(i + 1);
    if (u) {
      return racer({
        kind: u.me ? 'me' : 'gold', left: face(u.key, { own: u.me }), name: `${i + 1}. ${u.me ? 'Siz' : u.name}`,
        note: prize || "Sovrinli o'rin", score: u.score,
      });
    }
    return i < SHORT && racer({
      kind: 'free', left: badge(i + 1), name: prize || `${i + 1}-o'rin`,
      note: `Hali egasi yo'q.${minimums[i] ? ` Kamida ${minimums[i]} ta do'st kerak.` : ''}`,
    });
  });
  const away = (u) => (u.award ? `${u.award}-o'rin sizda` : u.next && `${u.next.place}-o'ringacha ${u.next.need} ta do'st`);
  const rest = top.filter((u) => !u.award).map((u) => ({
    mine: u.me, kind: u.me && 'me', left: face(u.key, { own: u.me }), name: u.me ? 'Siz' : u.name, note: away(u),
    score: u.me ? u.score : undefined,
  }));
  if (me && !top.some((u) => u.me)) {
    rest.push({ mine: true, kind: 'me', left: face('me', { own: true }), name: 'Siz', note: away(me), score: me.score });
  }
  const long = rest.length > SHORT;
  const mine = rest.findIndex((r) => r.mine);
  const visible = !long || showAll ? rest : mine >= SHORT ? [...rest.slice(0, SHORT - 1), rest[mine]] : rest.slice(0, SHORT);
  return [
    el('div', { class: 'racers-head' }, el('h2', {}, "Sovrinli o'rinlar")),
    el('ol', { class: 'racers' }, slots),
    rest.length > 0 && el('div', { class: 'racers-head' }, el('h2', {}, "O'ringa yaqinlar")),
    rest.length > 0 && el('ol', { class: 'racers' }, visible.map(racer)),
    long && el('button', {
      type: 'button', class: 'plain', 'aria-expanded': String(showAll), onclick: () => { showAll = !showAll; render(last); },
    }, showAll ? "Qisqa ko'rinish" : "Hammasini ko'rish"),
  ];
}

const standings = (top, c, me) => (hasRules(c) ? board(top, c, me) : racers(top, c, me));

// ---------- Shaxsiy natija ----------

function goal(s) {
  const { rank, score, award, next } = s.me;
  if (next && hasRules(s.contest)) return `Yana ${next.need} ta do'st bilan ${next.place}-o'ringa chiqasiz.`;
  if (!rank) return "1 ta do'st taklif qilsangiz, reytingga chiqasiz.";
  if (rank === 1) {
    const rival = s.top[1];
    return rival ? `Orqangizda ${rival.name}, farq ${score - rival.score} ta do'st.` : "Hozircha raqib yo'q. Farqni kattalashtiring.";
  }
  const place = Math.min(rank - 1, 10);
  const need = Math.max(1, s.top[place - 1].score - score + 1);
  return `${need} ta do'st bilan ${place}-o'ringa chiqasiz.`;
}

async function copyLink(link) {
  try {
    await navigator.clipboard.writeText(link);
    tg?.HapticFeedback?.notificationOccurred('success');
    toast('Havola nusxalandi');
  } catch {
    toast("Nusxalab bo'lmadi. Havolani bosib turib nusxalang.");
  }
}

function standing(s) {
  const { rank, score, banned, award, next } = s.me;
  if (banned) {
    return el('section', { class: 'card' }, el('h2', {}, 'Siz reytingda emassiz'),
      el('p', { class: 'muted' }, 'Admin sizni reytingdan chetlatgan.'));
  }
  const left = next?.need ?? 1;
  const status = award ? 'sovrin sizda' : `${next?.place ?? 1}-o'ringacha ${left} ta do'st`;
  const place = hasRules(s.contest) ? award : rank;
  return el('section', { class: 'card' },
    el('div', { class: 'mine-head' },
      el('h2', {}, place ? `Siz ${place}-o'rindasiz` : "Hali o'rningiz yo'q"),
      el('span', { class: 'muted' }, status)),
    el('div', { class: 'meter', 'aria-hidden': 'true' }, el('i', { style: `width:${award ? 100 : Math.round((score / (score + left)) * 100)}%` })),
    el('p', { class: 'muted', style: 'margin-top:12px' }, goal(s)),
    s.me.pending > 0 && el('p', { class: 'warn', style: 'margin-top:6px;font-size:15px' },
      `${s.me.pending} ta do'stingiz havolani ochgan, lekin hali hamma kanalga obuna bo'lmagan.`),
    el('div', { class: 'mine-link' },
      el('span', {}, s.link.replace('https://', '')),
      el('button', { type: 'button', class: 'small', onclick: () => copyLink(s.link) }, 'Nusxalash')));
}

// ---------- Boshqa bo'limlar ----------

function gate(channels) {
  return el('section', { class: 'card' },
    el('h2', {}, "Avval kanallarga obuna bo'ling"),
    el('p', { class: 'muted' }, 'Shundan keyin shaxsiy taklif havolangiz ochiladi.'),
    el('ul', { class: 'lines', style: 'margin-top:6px' }, channels.map((c) => el('li', {},
      tile(c.key, c.title), el('span', { class: 'grow' }, c.title),
      c.url && el('button', { type: 'button', class: 'small', onclick: () => openTelegram(c.url) }, "Obuna bo'lish")))));
}

function info(c) {
  return [
    c.prizes.length > 1 && el('details', {}, el('summary', {}, `Hamma sovrinlar: ${c.prizes.length} ta`),
      el('ol', { class: 'lines' }, c.prizes.map((p, i) => el('li', {}, badge(i + 1), el('span', { class: 'grow' }, p || `${i + 1}-o'rin`,
        c.minimums[i] > 0 && el('small', {}, `Kamida ${c.minimums[i]} ta do'st`)))))),
    c.description && el('details', {}, el('summary', {}, 'Konkurs haqida'), el('div', { class: 'prose' }, linkify(c.description))),
    el('details', {}, el('summary', {}, 'Ball qanday hisoblanadi?'),
      el('div', { class: 'prose' },
        c.minimums.some(Boolean) && el('p', {}, "Har bir o'rinning o'z sharti bor. Eng ko'p taklif qilgan odam 1-o'rin shartini bajarmasa, sharti to'g'ri kelgan keyingi o'rinni oladi."),
        el('p', {}, "Do'stingiz havolangiz orqali kirib, hamma kanalga obuna bo'lganda 1 ball yoziladi. Allaqachon qatnashayotgan odam hisoblanmaydi."),
        el('p', {}, 'U kanaldan chiqib ketsa, ball olib tashlanadi. Qaytsa, tiklanadi.'),
        el('p', {}, "Ball teng bo'lsa, shu natijaga oldin yetgan yuqori turadi."))),
  ];
}

const bar = (...buttons) => el('div', { class: 'bar' }, el('div', {}, buttons));
const page = (withBar, ...blocks) => el('div', { class: withBar ? 'page above-bar' : 'page' }, blocks.flat(2).filter(Boolean));

const check = action(async () => {
  const s = await load(true);
  if (s?.contest?.status !== 'active') return;
  if (s.subscribed) {
    tg?.HapticFeedback?.notificationOccurred('success');
    toast("Obuna tasdiqlandi. Endi do'stlaringizni taklif qiling.");
  } else {
    toast(s.unknown ? "Hozir tekshirib bo'lmadi. Birozdan keyin urinib ko'ring." : "Hali hamma kanalga obuna bo'lmadingiz.");
  }
});

// Tayyor post: rasm, sovrinlar va tugma. Telegram eski bo'lsa (8.0 dan past) yoki post tayyorlanmasa, oddiy havola ketadi.
async function share(s) {
  tg?.HapticFeedback?.impactOccurred('light');
  if (tg?.shareMessage && tg.isVersionAtLeast?.('8.0')) {
    try {
      const { id } = await call('share');
      tg.shareMessage(id);
      return;
    } catch (e) {
      console.warn('tayyor post', e.message);
    }
  }
  const prize = s.contest.prizes[0];
  openTelegram(`https://t.me/share/url?url=${encodeURIComponent(s.link)}&text=${encodeURIComponent(`${s.contest.title}${prize ? `, sovrin: ${prize}` : ''}`)}`);
}

// Banner ekranda haqiqatan ko'ringanda bir marta xabar beradi.
const seenAds = new Set();
const adEvent = (id, click) => call('adEvent', { id, click }).catch(() => {});
function userAd(ad) {
  const node = adBanner(ad, () => adEvent(ad.id, true));
  if (seenAds.has(ad.id) || !window.IntersectionObserver) return node;
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    watcher.disconnect();
    if (seenAds.has(ad.id)) return;
    seenAds.add(ad.id);
    adEvent(ad.id, false);
  }, { threshold: 0.5 });
  watcher.observe(node);
  return node;
}

// ---------- Ekranlar ----------

function finished(c, ad) {
  const winners = c.winners ?? [];
  return [
    stage({
      top: c.title,
      image: 'cup',
      title: !winners.length ? "G'olib aniqlanmadi" : winners.length === 1 ? "G'olib aniqlandi!" : "G'oliblar aniqlandi!",
      note: `Yakunlandi: ${showTime(c.endsAt)}`,
    }),
    page(false, racers(winners, c, null, true), ad,
      el('p', { class: 'muted', style: 'text-align:center' }, "Keyingi konkurs boshlanganda kanalda e'lon qilamiz."), info(c)),
  ];
}

function screen(s) {
  const c = s.contest;
  const ad = s.ad && userAd(s.ad);
  if (!c) {
    return s.last ? finished(s.last, ad)
      : [stage({ title: "Hozir konkurs yo'q", note: "Yangisi boshlanganda kanalda e'lon qilamiz." }), page(false, ad)];
  }
  if (c.status === 'scheduled') {
    return [prizeStage(c), page(false,
      el('h2', { id: 'count-title', style: 'text-align:center' }, 'Boshlanishiga qoldi'), bigClock(c.startsAt), ad, info(c))];
  }
  if (c.status !== 'active' || !('subscribed' in s)) {
    return [stage({ top: c.title, image: 'cup', title: "G'oliblar aniqlanmoqda", note: 'Obunalar qayta tekshirilyapti. Natija kanalda va shu yerda chiqadi.' }), page(false, ad)];
  }
  const people = el('p', { class: 'muted', style: 'text-align:center' }, `${s.participants} kishi qatnashyapti`);
  if (!s.subscribed) {
    return [prizeStage(c, chipClock(c.endsAt)),
      page(true, gate(s.channels), ad, standings(s.top, c), info(c), people),
      bar(el('button', { type: 'button', class: 'hot', onclick: check }, icon('check'), 'Obunani tekshirish'))];
  }
  return [prizeStage(c, chipClock(c.endsAt)),
    page(true, standing(s), ad, standings(s.top, c, s.me.banned ? null : s.me), info(c), people),
    bar(el('button', { type: 'button', class: 'hot', onclick: action(() => share(s)) }, icon('send'), "Do'st taklif qilish"),
      el('button', { type: 'button', class: 'square', 'aria-label': 'Havolani nusxalash', onclick: () => copyLink(s.link) }, icon('copy')))];
}

function render(s) {
  last = s;
  clockTarget = null;
  // Yangilanganda ochiq turgan bo'limlar yopilib qolmasin.
  const open = new Set([...home.querySelectorAll('details[open]')].map((d) => d.firstChild.textContent));
  home.replaceChildren(...screen(s));
  for (const d of home.querySelectorAll('details')) d.open = open.has(d.firstChild.textContent);
  drawClock();
}

let lastJson = '';
async function load(force = false) {
  const s = await call('state', force === true ? { check: true } : {});
  clockSkew = s.now - Math.floor(Date.now() / 1000);
  tabs.hidden = !s.isAdmin;
  // Hech narsa o'zgarmagan bo'lsa ekran qayta chizilmaydi.
  const json = JSON.stringify({ ...s, now: 0 });
  if (json !== lastJson) render(s);
  lastJson = json;
  loadPhotos((s.top ?? s.last?.winners ?? []).slice(0, 10).map((u) => u.key), () => call('photos'));
  loadPhotos((s.channels ?? []).map((c) => c.key), (ids) => call('chatPhotos', { ids }));
  return s;
}

function openTab(name) {
  home.hidden = name !== 'home';
  adminPage.hidden = name !== 'admin';
  document.body.classList.toggle('manage', name === 'admin');
  for (const b of tabs.children) b.setAttribute('aria-current', String(b.dataset.tab === name));
  scrollTo(0, 0);
  if (name === 'admin') showAdmin(adminPage);
}
tabs.addEventListener('click', (e) => {
  if (!e.target.dataset.tab) return;
  openTab(e.target.dataset.tab);
  if (e.target.dataset.tab === 'home') load().catch((err) => toast(err.message));
});

async function boot() {
  try {
    const s = await load();
    openTab(s.isAdmin && location.hash.startsWith('#admin') ? 'admin' : 'home');
  } catch (e) {
    home.replaceChildren(stage({ title: "Ochib bo'lmadi", note: e.message }),
      bar(el('button', { type: 'button', class: 'hot', onclick: boot }, 'Qayta urinish')));
  }
}

// Bitta bo'lim ochilsa, avval ochilgani yopiladi (admin paneldagi Tarix'da ham).
document.addEventListener('toggle', (e) => {
  if (e.target.tagName !== 'DETAILS' || !e.target.open) return;
  for (const d of e.target.closest('main').querySelectorAll('details[open]')) if (d !== e.target) d.open = false;
}, true); // toggle hodisasi yuqoriga ko'tarilmaydi, shuning uchun capture

applyTheme();
tg?.ready();
tg?.expand();
// Pastga surganda ilova tasodifan yopilib qolmasin (Telegram 7.7+).
if (tg?.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes();
// Uzoq bosish yoki o'ng tugma menyusi faqat yozish maydoni va havolada qoladi.
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('input, textarea, .mine-link span')) e.preventDefault();
});
setInterval(drawClock, 1000);
setInterval(() => {
  if (!document.hidden && !home.hidden) load().catch(() => {});
}, 20000);
// Kanalga obuna bo'lib qaytganda darrov yangilanadi.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !home.hidden) load().catch(() => {});
});
boot();
