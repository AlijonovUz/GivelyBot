// Brauzerning standart sana va ro'yxat oynalari o'rniga: pastdan chiqadigan tanlagichlar.
import { el, icon, tg, tile, toInput } from './lib.js';

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const WEEK = ['Du', 'Se', 'Cho', 'Pa', 'Ju', 'Sha', 'Ya'];
const ROW = 44; // g'ildirakdagi bitta qator balandligi, style.css bilan bir xil

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const nowLocal = () => toInput(Math.floor(Date.now() / 1000)); // Toshkent vaqti

// "2026-12-31T22:00" -> "31-dekabr, 22:00". Boshqa yil bo'lsa, yil ham yoziladi.
function label(value) {
  const [date, time] = value.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const year = date.slice(0, 4) === nowLocal().slice(0, 4) ? '' : ` ${y}`;
  return `${d}-${MONTHS[m - 1].toLowerCase()}${year}, ${time}`;
}

const tick = () => tg?.HapticFeedback?.selectionChanged();

// <dialog> fokusni o'zi ushlab turadi, Esc va fonni bosish yopadi.
export function sheet(title, ...content) {
  const dialog = el('dialog', { class: 'sheet', 'aria-label': title },
    el('div', { class: 'sheet-body' },
      el('div', { class: 'sheet-head' }, el('h2', {}, title),
        el('button', { type: 'button', class: 'round', 'aria-label': 'Yopish', onclick: () => dialog.close() }, icon('close'))),
      content));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

// Aylantiriladigan ustun. Qatorni bosish ham, surish ham tanlaydi.
function wheel(name, values, start) {
  let current = start;
  const mark = () => {
    for (const b of list.children) b.setAttribute('aria-pressed', String(b.dataset.value === current));
  };
  const list = el('div', { class: 'wheel', role: 'group', 'aria-label': name }, values.map((v, i) => el('button', {
    type: 'button',
    'data-value': v,
    onclick: () => { current = v; mark(); list.scrollTo({ top: i * ROW, behavior: 'smooth' }); },
  }, v)));
  list.addEventListener('scroll', () => {
    const v = values[Math.min(values.length - 1, Math.max(0, Math.round(list.scrollTop / ROW)))];
    if (v !== current) { current = v; mark(); tick(); }
  }, { passive: true });
  mark();
  return { node: list, place: () => { list.scrollTop = values.indexOf(start) * ROW; }, value: () => current };
}

function openDate(title, value, min, onPick) {
  let day = value.slice(0, 10);
  let [year, month] = day.split('-').map(Number);
  month -= 1;
  const today = nowLocal().slice(0, 10);

  const caption = el('strong', { 'aria-live': 'polite' });
  const grid = el('div', { class: 'days' });
  const move = (step) => {
    month += step;
    year += Math.floor(month / 12);
    month = (month + 12) % 12;
    draw();
  };
  const back = el('button', { type: 'button', class: 'round', 'aria-label': 'Oldingi oy', onclick: () => move(-1) }, icon('left'));
  const next = el('button', { type: 'button', class: 'round', 'aria-label': 'Keyingi oy', onclick: () => move(1) }, icon('right'));

  function draw() {
    caption.textContent = `${MONTHS[month]} ${year}`;
    back.disabled = isoDay(year, month, 1) <= min;
    const shift = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7; // hafta dushanbadan
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    grid.replaceChildren(
      ...WEEK.map((w) => el('span', { 'aria-hidden': 'true' }, w)),
      ...Array.from({ length: count }, (_, i) => {
        const iso = isoDay(year, month, i + 1);
        return el('button', {
          type: 'button',
          class: iso === today && 'today',
          style: i === 0 && `grid-column-start:${shift + 1}`,
          disabled: iso < min,
          'aria-pressed': String(iso === day),
          'aria-label': `${i + 1}-${MONTHS[month].toLowerCase()} ${year}`,
          onclick: () => { day = iso; tick(); draw(); grid.querySelector('[aria-pressed="true"]')?.focus(); },
        }, String(i + 1));
      }),
    );
  }
  draw();

  const [h, m] = value.slice(11).split(':');
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => pad(i * 5)), m])].sort();
  const hour = wheel('Soat', Array.from({ length: 24 }, (_, i) => pad(i)), h);
  const minute = wheel('Daqiqa', minutes, m);

  const dialog = sheet(title,
    el('div', { class: 'month' }, back, caption, next),
    grid,
    el('div', { class: 'time' }, el('span', {}, 'Vaqti'), el('div', { class: 'wheels' }, hour.node, el('b', { 'aria-hidden': 'true' }, ':'), minute.node)),
    el('button', {
      type: 'button', class: 'hot wide', onclick: () => { onPick(`${day}T${hour.value()}:${minute.value()}`); dialog.close(); },
    }, 'Tanlash'));
  hour.place();
  minute.place();
}

const control = (name, image, onclick, disabled) => {
  const text = el('span', { class: 'grow' });
  const button = el('button', { type: 'button', class: 'picker', disabled, onclick }, icon(image), text, icon('down'));
  const node = el('div', { class: 'field' }, el('span', { class: 'field-label' }, name), button);
  const show = (value, empty) => {
    text.textContent = value ?? empty;
    text.classList.toggle('muted', value === null);
    button.setAttribute('aria-label', `${name}: ${value ?? empty}`);
  };
  return { node, show };
};

// suggest() - hali tanlanmagan bo'lsa ochiladigan vaqt, min() - eng erta kun.
export function dateField({ name, value = null, disabled = false, suggest, min }) {
  const field = {
    value,
    node: null,
  };
  const { node, show } = control(name, 'calendar', () => {
    const earliest = min?.() ?? nowLocal().slice(0, 10);
    let start = field.value ?? suggest();
    if (start.slice(0, 10) < earliest) start = earliest + start.slice(10);
    openDate(name, start, earliest, (picked) => { field.value = picked; draw(); });
  }, disabled);
  const draw = () => show(field.value && label(field.value), 'Tanlang');
  field.node = node;
  draw();
  return field;
}

// options() -> [{ id, title }]. Ro'yxat bo'sh bo'lsa onEmpty() chaqiriladi.
export function chatField({ name, value = null, options, onEmpty }) {
  const field = { value, node: null, draw: null };
  const { node, show } = control(name, 'channel', () => {
    if (!options().length) { onEmpty(); return; }
    const dialog = sheet(name, el('div', { class: 'choices' }, options().map((o) => el('button', {
      type: 'button',
      'aria-pressed': String(o.id === field.value),
      onclick: () => { field.value = o.id; field.draw(); tick(); dialog.close(); },
    }, tile(o.id, o.title), el('span', { class: 'grow' }, o.title), o.id === field.value && icon('check')))));
  });
  field.node = node;
  field.draw = () => {
    const list = options();
    if (!list.some((o) => o.id === field.value)) field.value = list[0]?.id ?? null;
    show(list.find((o) => o.id === field.value)?.title ?? null, "Avval kanal qo'shing");
  };
  field.draw();
  return field;
}

// Bir necha kun keyingi vaqt, "2026-12-31T20:00" ko'rinishida.
export function addDays(value, days) {
  const ms = Date.parse(`${value}:00Z`) + days * 86400000;
  return new Date(ms).toISOString().slice(0, 16);
}
export function nextHour() {
  return `${new Date(Date.parse(`${nowLocal()}:00Z`) + 3600000).toISOString().slice(0, 13)}:00`;
}
