import { action, call, confirmDialog, el, openTelegram, placeBadge, showTime, toInput, toast } from './lib.js';

let root;
let data;

const send = (name, input = {}) => call('admin', { action: name, ...input });

async function apply(name, input, message) {
  data = await send(name, input);
  render();
  if (message) toast(message);
}

export async function showAdmin(node) {
  root = node;
  if (!data) root.replaceChildren(el('p', { class: 'loading' }, 'Yuklanmoqda…'));
  try {
    data = await send('overview');
    render();
  } catch (e) {
    root.replaceChildren(el('p', { class: 'loading' }, e.message));
  }
}

const field = (label, input) => el('label', {}, label, input);

// ---------- Kanallar ----------

function chatRow(c) {
  const note = !c.botAdmin ? 'Bot admin emas' : c.required ? 'Obuna majburiy' : 'Majburiy emas';
  return el('li', {},
    el('span', { class: 'grow' }, c.title, el('small', {}, c.username ? `@${c.username} · ${note}` : note)),
    el('button', {
      type: 'button',
      class: c.required ? 'danger small' : 'quiet small',
      onclick: action(() => apply('setRequired', { chatId: c.id, required: !c.required })),
    }, c.required ? 'Olib tashlash' : 'Majburiy qilish'));
}

function chatsCard() {
  const input = el('input', { name: 'chat', placeholder: '@kanal', autocomplete: 'off', required: true });
  return el('section', { class: 'card stack' },
    el('h2', {}, 'Kanallar'),
    el('p', { class: 'muted' }, "Botni kanalga admin qiling, u shu ro'yxatda paydo bo'ladi."),
    data.chats.length > 0 && el('ul', { class: 'list' }, data.chats.map(chatRow)),
    el('button', {
      type: 'button',
      class: 'quiet wide',
      onclick: () => openTelegram(`https://t.me/${data.bot}?startchannel&admin=post_messages+invite_users`),
    }, "Botni kanalga qo'shish"),
    el('form', { onsubmit: action(() => apply('addChat', { chat: input.value }, "Kanal qo'shildi")) },
      field("Yoki username orqali qo'shish", input),
      el('button', { type: 'submit', class: 'quiet wide', style: 'margin-top:8px' }, "Qo'shish")));
}

// ---------- Konkurs formasi ----------

function contestForm() {
  const c = data.contest;
  const running = c?.status === 'active';
  const title = el('input', { maxlength: 100, required: true, value: c?.title ?? '' });
  const description = el('textarea', { maxlength: 1500, value: c?.description ?? '' });
  const startsAt = el('input', { type: 'datetime-local', required: true, disabled: running, value: c && toInput(c.startsAt) });
  const endsAt = el('input', { type: 'datetime-local', required: true, value: c && toInput(c.endsAt) });
  const count = el('input', {
    type: 'number', inputmode: 'numeric', min: 1, max: data.maxWinners, required: true, value: c?.winnersCount ?? 3,
  });
  const channels = data.chats.filter((x) => x.canPost);
  const channel = el('select', { required: true },
    channels.length ? null : el('option', { value: '' }, "Avval botni kanalga admin qiling"),
    channels.map((x) => el('option', { value: x.id }, x.title)));
  if (c) channel.value = c.announceChatId;

  // Son o'zgarganda kiritilgan mukofotlar saqlanib qoladi.
  const prizes = [...(c?.prizes ?? [])];
  const prizeBox = el('div', { class: 'stack' });
  const drawPrizes = () => {
    const n = Math.min(Math.max(Number(count.value) || 0, 0), data.maxWinners);
    prizeBox.replaceChildren(...Array.from({ length: n }, (_, i) => field(`${i + 1}-o'rin mukofoti`,
      el('input', { maxlength: 80, value: prizes[i] ?? '', oninput: (e) => { prizes[i] = e.target.value; } }))));
  };
  count.addEventListener('input', drawPrizes);
  drawPrizes();

  const submit = action(() => apply('saveContest', {
    id: c?.id,
    title: title.value,
    description: description.value,
    startsAt: startsAt.value,
    endsAt: endsAt.value,
    winnersCount: Number(count.value),
    prizes: Array.from({ length: Number(count.value) }, (_, i) => prizes[i] ?? ''),
    announceChatId: Number(channel.value),
  }, 'Saqlandi'));

  return el('form', { class: 'card stack', onsubmit: submit },
    el('h2', {}, c ? 'Konkursni tahrirlash' : 'Yangi konkurs'),
    field('Nomi', title),
    field('Tavsif', description),
    field('Boshlanishi (Toshkent vaqti)', startsAt),
    field('Tugashi (Toshkent vaqti)', endsAt),
    field("G'oliblar soni", count),
    prizeBox,
    field("E'lon kanali", channel),
    el('button', { type: 'submit', class: 'wide' }, c ? 'Saqlash' : 'Konkursni yaratish'),
    c && el('button', {
      type: 'button',
      class: 'danger wide',
      onclick: action(async () => {
        if (await confirmDialog("Konkurs bekor qilinsinmi? G'oliblar aniqlanmaydi, qaytarib bo'lmaydi.")) {
          await apply('cancelContest', { id: c.id }, 'Bekor qilindi');
        }
      }),
    }, 'Konkursni bekor qilish'));
}

const STATUS = { scheduled: 'Boshlanishi kutilmoqda', active: 'Davom etyapti', finishing: "G'oliblar aniqlanmoqda" };

function statusCard() {
  const c = data.contest;
  return el('section', { class: 'card stack' },
    el('h2', {}, STATUS[c.status]),
    el('p', {}, `${showTime(c.startsAt)} dan ${showTime(c.endsAt)} gacha`),
    c.status !== 'scheduled' && el('p', { class: 'muted' }, `Ishtirokchilar: ${c.participants}`),
    c.status === 'active' && c.startAnnounced === 2 && resendButton(c.id, 'start'));
}

const resendButton = (id, kind) => el('button', {
  type: 'button',
  class: 'quiet wide',
  onclick: action(() => apply('resend', { id, kind }, "E'lon yuborildi")),
}, "E'lon yuborilmadi. Qayta yuborish");

// ---------- Ishtirokchilar ----------

function participantsCard() {
  const id = data.contest.id;
  const list = el('ul', { class: 'list' });
  const input = el('input', { type: 'search', placeholder: 'Ism, @username yoki ID', 'aria-label': 'Qidirish' });

  const row = (p) => el('li', {},
    el('span', { class: 'grow' }, p.name,
      el('small', {}, `${p.username ? `@${p.username}` : p.id} · ${p.score} ball, ${p.invited} ta kirgan`
        + `${p.subscribed ? '' : " · obuna emas"}`)),
    el('button', {
      type: 'button',
      class: p.banned ? 'quiet small' : 'danger small',
      onclick: action(async () => {
        await send('setBanned', { id, userId: p.id, banned: !p.banned });
        await load();
      }),
    }, p.banned ? 'Qaytarish' : 'Chetlatish'));

  async function load() {
    const rows = await send('participants', { id, query: input.value });
    list.replaceChildren(...(rows.length ? rows.map(row) : [el('li', { class: 'muted' }, 'Hech kim topilmadi')]));
  }
  load().catch((e) => toast(e.message));

  return el('section', { class: 'card stack' },
    el('h2', {}, 'Ishtirokchilar'),
    el('form', { class: 'row fit', onsubmit: action(load) },
      input, el('button', { type: 'submit', class: 'quiet', style: 'margin-top:4px' }, 'Qidirish')),
    list);
}

// ---------- Tarix ----------

const historyCard = () => el('section', { class: 'card stack' },
  el('h2', {}, "O'tgan konkurslar"),
  data.history.map((c) => el('details', {},
    el('summary', {}, `${c.title}, ${showTime(c.endsAt)}`),
    c.winners.length
      ? el('ol', { class: 'list' }, c.winners.map((w) => el('li', {},
        placeBadge(w.place),
        el('span', { class: 'grow' }, w.name,
          el('small', {}, `${w.username ? `@${w.username}` : `ID ${w.userId}`}${w.prize ? ` · ${w.prize}` : ''}`)),
        el('span', { class: 'num' }, String(w.score)))))
      : el('p', { class: 'muted' }, "G'olib aniqlanmadi."),
    c.endAnnounced === 2 && resendButton(c.id, 'end'))));

function render() {
  const c = data.contest;
  root.replaceChildren(...[
    c && statusCard(),
    c?.status === 'active' && participantsCard(),
    !c && chatsCard(), // yangi konkurs uchun avval kanal kerak
    c?.status !== 'finishing' && contestForm(),
    c && chatsCard(),
    data.history.length > 0 && historyCard(),
  ].filter(Boolean));
}
