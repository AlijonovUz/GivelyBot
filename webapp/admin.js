import {
  action, adBanner, badge, call, confirmDialog, el, face, icon, loadPhotos, openTelegram, showTime, tile, toInput, toast,
} from './lib.js';
import { addDays, chatField, dateField, nextHour, sheet } from './picker.js';

let root;
let data;
let pane = 'contest';
let editing = false;
let draft = null; // yarim to'ldirilgan forma bo'limlar orasida yo'qolmaydi

const send = (name, input = {}) => call('admin', { action: name, ...input });
const askChatPhotos = () => loadPhotos(data.chats.map((c) => c.id), (part) => send('chatPhotos', { ids: part }));
const askPhotos = (ids) => loadPhotos(ids, (part) => send('photos', { ids: part }));

async function apply(name, input, message) {
  data = await send(name, input);
  render();
  if (message) toast(message);
}

export async function showAdmin(node) {
  root = node;
  if (!data) root.replaceChildren(el('div', { class: 'page' }, el('div', { class: 'ghost' }), el('div', { class: 'ghost' })));
  try {
    const fresh = await send('overview');
    if (JSON.stringify(fresh.contest) !== JSON.stringify(data?.contest)) draft = null;
    data = fresh;
    render();
  } catch (e) {
    root.replaceChildren(el('div', { class: 'page' }, el('p', {}, e.message)));
  }
}

const head = (title, right) => el('div', { class: 'admin-head' }, el('h1', {}, title), right);
const field = (label, input) => el('label', {}, label, input);
const handle = (p) => (p.username ? `@${p.username}` : `ID ${p.userId ?? p.id}`);

const resendButton = (id, kind) => el('button', {
  type: 'button', class: 'wide', onclick: action(() => apply('resend', { id, kind }, "E'lon yuborildi")),
}, "E'lonni qayta yuborish");

// ---------- Konkurs ----------

const STATUS = { scheduled: 'Boshlanishi kutilmoqda', active: 'Davom etyapti', finishing: "G'oliblar aniqlanmoqda" };

// E'lonlarni bot o'zi yuboradi, admin faqat namunasini ko'radi.
function postsCard(c) {
  const channel = data.chats.find((x) => x.id === c.announceChatId)?.title ?? 'Kanal';
  const start = { 0: "Boshlanganda o'zi chiqadi.", 1: 'Yuborildi.', 2: 'Yuborilmadi.' }[c.startAnnounced];
  return el('section', { class: 'card' },
    el('h2', {}, "E'lonlar"),
    el('p', { class: 'muted' }, `${channel} kanaliga bot o'zi yuboradi, post yozish shart emas.`),
    el('ul', { class: 'lines', style: 'margin:6px 0 10px' },
      el('li', {}, icon('channel'), el('span', { class: 'grow' }, 'Boshlanish posti', el('small', { class: c.startAnnounced === 2 && 'warn' }, start))),
      el('li', {}, icon('cup'), el('span', { class: 'grow' }, "G'oliblar posti", el('small', {}, "Tugaganda o'zi chiqadi.")))),
    el('button', {
      type: 'button', class: 'wide',
      onclick: action(async () => { await send('preview', { id: c.id }); toast('Namuna botdagi chatingizga yuborildi'); }),
    }, "Postlar namunasini ko'rish"),
    c.status === 'active' && c.postLinked && !c.postPinned && el('button', {
      type: 'button', class: 'wide', style: 'margin-top:10px', onclick: action(() => apply('pinPost', { id: c.id }, 'Post kanalga qadaldi')),
    }, 'Postni qadash'));
}

// Bot raqamini bilmaydigan post (yangilanishdan oldin chiqqan) uchun bir martalik ulash.
function linkPostCard(c) {
  const input = el('input', { required: true, maxlength: 200, inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', placeholder: 'https://t.me/kanal/123' });
  return el('form', {
    class: 'card stack',
    onsubmit: action(() => apply('linkPost', { id: c.id, url: input.value }, 'Kanaldagi post yangilandi')),
  },
  el('h2', {}, 'Kanaldagi postni ulash'),
  el('p', { class: 'muted' }, "Bu post bot yangilanishidan oldin chiqqan. Havolasini bir marta kiriting: post hozirgi ma'lumotlar bilan yangilanadi, keyin konkursni tahrirlasangiz, o'zi o'zgaradi."),
  field('Boshlanish postining havolasi', input),
  el('button', { type: 'submit', class: 'wide' }, 'Ulash va yangilash'));
}

// Belgisi bor g'oliblar: admin hal qilmaguncha natija e'lon qilinmaydi.
function heldCard(c) {
  const decide = (w, approve) => action(async () => {
    const question = approve
      ? `${w.name} ${w.place}-o'rinda qolsinmi? Boshqa savol qolmasa, natija kanalga chiqadi.`
      : `${w.name} chetlatilsinmi? O'rni keyingi odamga o'tadi. Boshqa savol qolmasa, natija kanalga chiqadi.`;
    if (await confirmDialog(question)) await apply('decide', { id: c.id, userId: w.id, approve }, approve ? 'Tasdiqlandi' : 'Chetlatildi');
  });
  return el('section', { class: 'card stack' },
    el('h2', {}, 'Qaroringiz kutilyapti'),
    el('p', { class: 'muted' }, "Natija hali e'lon qilinmadi. Belgi isbot emas, avval do'stlarini ko'ring."),
    c.held.map((w) => el('div', { class: 'held' },
      el('div', { class: 'racer' }, face(w.id), el('span', { class: 'grow' }, el('b', {}, `${w.place}. ${w.name}, ${w.score}`),
        w.prize && el('small', {}, w.prize), w.signs.map((sign) => el('small', { class: 'warn' }, sign)))),
      el('button', { type: 'button', class: 'wide', onclick: () => openFriends(c, { ...w, invited: w.score }, () => apply('overview')) }, "Do'stlarini ko'rish"),
      el('div', { class: 'pair' },
        el('button', { type: 'button', class: 'unban', onclick: decide(w, true) }, 'Tasdiqlash'),
        el('button', { type: 'button', class: 'ban', onclick: decide(w, false) }, 'Chetlatish')))));
}

function contestHome() {
  const c = data.contest;
  const leaders = el('ol', { class: 'lines' }, el('li', { class: 'muted' }, 'Yuklanmoqda…'));
  if (c.held.length) askPhotos(c.held.map((w) => w.id));
  if (c.status !== 'scheduled') {
    send('participants', { id: c.id, query: '' }).then((rows) => {
      const top = rows.filter((p) => p.score > 0 && p.subscribed && !p.banned).slice(0, 3);
      leaders.replaceChildren(...(top.length
        ? top.map((p, i) => el('li', {}, face(p.id), // sovrin shartga bog'liq, o'ringa emas
         
          el('span', { class: 'grow' }, `${i + 1}. ${p.name}`, el('small', {}, p.award ? c.prizes[p.award - 1] || `${p.award}-o'rin sovrini` : 'Sovrinsiz')),
          el('span', { class: 'num' }, String(p.score))))
        : [el('li', { class: 'muted' }, "Hali hech kim do'st taklif qilmadi.")]));
      askPhotos(top.map((p) => p.id));
    }).catch((e) => toast(e.message));
  }
  const stat = (n, label) => el('div', {}, el('b', {}, String(n)), el('span', {}, label));
  return [
    head('Boshqaruv'),
    el('section', { class: 'show' },
      el('img', { src: 'img/cup.webp', alt: '' }),
      el('span', { class: 'state' }, el('i', { class: c.status === 'active' && 'on' }), STATUS[c.status]),
      el('h2', {}, c.title),
      el('p', {}, c.status === 'scheduled' ? 'Boshlanadi' : 'Tugaydi', el('strong', {}, showTime(c.status === 'scheduled' ? c.startsAt : c.endsAt)))),
    c.status === 'active' && c.startAnnounced === 2 && el('section', { class: 'card stack' },
      el('p', { class: 'warn' }, "Boshlanish e'loni kanalga yuborilmadi."), resendButton(c.id, 'start')),
    c.held.length > 0 && heldCard(c),
    c.status === 'active' && c.startAnnounced === 1 && !c.postLinked && linkPostCard(c),
    el('div', { class: 'stats' }, stat(c.participants, 'ishtirokchi'),
      stat(data.chats.filter((x) => x.required).length, 'kanal'), stat(c.winnersCount, 'sovrin')),
    c.status !== 'scheduled' && el('section', { class: 'card' }, el('h2', {}, 'Oldindagilar'), leaders),
    postsCard(c),
    c.status !== 'finishing' && el('button', { type: 'button', class: 'wide', onclick: () => { editing = true; render(); scrollTo(0, 0); } }, 'Konkursni tahrirlash'),
  ];
}

function buildForm() {
  const c = data.contest;
  const title = el('input', { maxlength: 100, required: true, value: c?.title ?? '' });
  const description = el('textarea', { maxlength: 1500, value: c?.description ?? '' });
  const startsAt = dateField({
    name: 'Boshlanishi', value: c && toInput(c.startsAt), disabled: c?.status === 'active', suggest: nextHour,
  });
  const endsAt = dateField({
    name: 'Tugashi',
    value: c && toInput(c.endsAt),
    suggest: () => addDays(startsAt.value ?? nextHour(), 7),
    // Tugash kuni bugundan ham, boshlanish kunidan ham oldin bo'lmasin.
    min: () => [startsAt.value, nextHour()].filter(Boolean).sort().at(-1).slice(0, 10),
  });
  const channel = chatField({
    name: "E'lon chiqadigan kanal",
    value: c?.announceChatId ?? null,
    options: () => data.chats.filter((x) => x.canPost),
    onEmpty: () => { pane = 'chats'; render(); scrollTo(0, 0); },
  });

  // Son kamayib yana ko'paysa, kiritilgan sovrinlar saqlanib qoladi.
  const prizes = [...(c?.prizes ?? [])];
  const minimums = [...(c?.minimums ?? [])];
  let count = c?.winnersCount ?? 3;
  const output = el('output', {});
  const prizeBox = el('div', { class: 'prizes' });
  const minus = el('button', { type: 'button', 'aria-label': "G'oliblar sonini kamaytirish", onclick: () => change(-1) }, icon('minus'));
  const plus = el('button', { type: 'button', 'aria-label': "G'oliblar sonini ko'paytirish", onclick: () => change(1) }, icon('plus'));
  const prizeRow = (i) => el('div', {}, badge(i + 1), el('input', {
    maxlength: 80, 'aria-label': `${i + 1}-o'rin sovrini`, placeholder: `${i + 1}-o'rin sovrini`, value: prizes[i] ?? '',
    oninput: (e) => { prizes[i] = e.target.value; },
  }), el('input', {
    class: 'min', type: 'number', min: 0, max: 100000, inputmode: 'numeric', placeholder: '0', value: minimums[i] || '',
    'aria-label': `${i + 1}-o'rin uchun kamida nechta do'st`, oninput: (e) => { minimums[i] = e.target.value; },
  }));
  // Ishtirokchilarga shaxsiy xabar: faqat konkurs boshlangan bo'lsa ma'noga ega.
  let notify = true;
  const notifySwitch = el('button', {
    type: 'button', class: 'switch', role: 'switch', 'aria-checked': 'true', 'aria-label': 'Ishtirokchilarga xabar yuborish',
    onclick: () => { notify = !notify; notifySwitch.setAttribute('aria-checked', String(notify)); },
  });
  function change(step) {
    count = Math.min(Math.max(count + step, 1), data.maxWinners);
    output.textContent = count;
    minus.disabled = count === 1;
    plus.disabled = count === data.maxWinners;
    while (prizeBox.children.length > count) prizeBox.lastChild.remove();
    while (prizeBox.children.length < count) prizeBox.append(prizeRow(prizeBox.children.length));
  }
  change(0);

  const submit = action(async () => {
    data = await send('saveContest', {
      id: c?.id,
      title: title.value,
      description: description.value,
      startsAt: startsAt.value,
      endsAt: endsAt.value,
      winnersCount: count,
      prizes: Array.from({ length: count }, (_, i) => prizes[i] ?? ''),
      minimums: Array.from({ length: count }, (_, i) => Number(minimums[i]) || 0),
      notify: c?.status === 'active' && notify,
      announceChatId: channel.value,
    });
    draft = null;
    editing = false;
    render();
    scrollTo(0, 0);
    const told = data.notified ? `. ${data.notified} kishiga xabar yuborilyapti` : '';
    toast(({
      ok: 'Saqlandi, kanaldagi post ham yangilandi',
      failed: "Saqlandi, lekin kanaldagi post yangilanmadi. Bot kanalda admin ekanini tekshirib, qayta saqlang",
      unknown: "Saqlandi. Kanaldagi post yangilanishi uchun uning havolasini kiriting",
    }[data.post] ?? (c ? "O'zgarishlar saqlandi" : 'Konkurs yaratildi')) + told);
  });

  const node = el('form', { class: 'stack', onsubmit: submit },
    field('Nomi', title),
    field('Tavsif', description),
    el('div', { class: 'pair' }, startsAt.node, endsAt.node),
    el('p', { class: 'muted', style: 'margin-top:8px' }, "Vaqtlar Toshkent bo'yicha."),
    el('section', { class: 'card' },
      el('div', { class: 'step' },
        el('span', {}, el('h2', {}, "G'oliblar soni"), el('span', { class: 'muted' }, `1 dan ${data.maxWinners} gacha`)),
        el('div', {}, minus, output, plus)),
      el('p', { class: 'muted', style: 'margin-top:12px' }, "Chapda sovrin nomi, o'ngda uni olish uchun kamida nechta do'st kerakligi. Bo'sh qoldirsangiz, shart yo'q."),
      prizeBox),
    channel.node,
    c?.status === 'active' && el('div', { class: 'racer' }, el('span', { class: 'grow', style: 'padding-left:8px' },
      el('b', {}, 'Xabar yuborish'), el('small', {}, "Vaqt, sovrin yoki shart o'zgarsa, bot har bir ishtirokchiga yozadi.")), notifySwitch),
    el('button', { type: 'submit', class: 'hot wide' }, c ? "O'zgarishlarni saqlash" : 'Konkursni yaratish'),
    c && el('button', { type: 'button', class: 'wide', onclick: () => { editing = false; draft = null; render(); } }, 'Orqaga'),
    c && el('button', {
      type: 'button',
      class: 'ban wide',
      onclick: action(async () => {
        if (await confirmDialog("Konkurs bekor qilinsinmi? G'oliblar aniqlanmaydi, qaytarib bo'lmaydi.")) {
          draft = null;
          editing = false;
          await apply('cancelContest', { id: c.id }, 'Konkurs bekor qilindi');
        }
      }),
    }, 'Konkursni bekor qilish'));
  // Yangi ulangan kanal forma qayta yaratilmasdan ro'yxatga tushadi.
  return { node, drawChannels: channel.draw };
}

function contestPane() {
  const c = data.contest;
  if (c && (!editing || c.status === 'finishing')) return contestHome();
  draft ??= buildForm();
  draft.drawChannels();
  return [head(c ? 'Tahrirlash' : 'Yangi konkurs'), draft.node];
}

// ---------- Ishtirokchilar ----------

// Odam taklif qilganlar: qachon kirgani, username bor-yo'qligi. Soxtasini shu yerda chetlatsa bo'ladi.
function openFriends(c, person, onClose) {
  const list = el('ul', { class: 'racers' }, el('li', { class: 'muted' }, 'Yuklanmoqda…'));
  let changed = false;
  const row = (f) => el('li', { class: 'racer' }, face(f.id, { off: f.banned }),
    el('span', { class: 'grow' }, el('b', {}, f.name),
      el('small', {}, f.username ? `@${f.username}` : "Username yo'q"),
      el('small', { class: !f.banned && !f.subscribed && 'warn' },
        `${showTime(f.joinedAt)}${f.banned ? ', chetlatilgan' : f.subscribed ? '' : ', obuna emas'}`)),
    el('button', {
      type: 'button', class: f.banned ? 'unban small' : 'ban small',
      onclick: action(async () => {
        await send('setBanned', { id: c.id, userId: f.id, banned: !f.banned });
        changed = true;
        await load();
      }),
    }, f.banned ? 'Qaytarish' : 'Chetlatish'));
  async function load() {
    const rows = await send('friends', { id: c.id, userId: person.id });
    list.replaceChildren(...rows.map(row));
    askPhotos(rows.map((f) => f.id));
  }
  const dialog = sheet(`${person.name} taklif qilganlar`,
    person.signs.length > 0 && el('p', { class: 'warn', style: 'margin-bottom:12px;font-size:15px' }, `${person.signs.join(', ')}. Bu isbot emas, ro'yxatni o'zingiz ko'ring.`),
    list,
    person.invited > 100 && el('p', { class: 'muted', style: 'margin-top:12px' }, 'Oxirgi 100 tasi ko\'rsatilgan.'));
  dialog.addEventListener('close', () => { if (changed) onClose().catch((e) => toast(e.message)); });
  load().catch((e) => toast(e.message));
}

function peoplePane() {
  const c = data.contest;
  if (c?.status !== 'active') {
    return [head('Ishtirokchilar'), el('section', { class: 'card' }, el('h2', {}, "Hozir faol konkurs yo'q"),
      el('p', { class: 'muted' }, "Konkurs boshlanganda ishtirokchilar shu yerda ko'rinadi."))];
  }
  const list = el('ul', { class: 'racers' });
  const input = el('input', { type: 'search', enterkeyhint: 'search', placeholder: 'Ism, @username yoki ID', 'aria-label': 'Ishtirokchini qidirish' });

  const personRow = (p) => el('li', { class: 'racer' }, face(p.id, { off: p.banned }),
    el('button', { type: 'button', class: 'grow who', disabled: !p.invited, onclick: () => openFriends(c, p, load) }, el('b', {}, `${p.name}, ${p.score}`),
      el('small', { class: !p.banned && !p.subscribed && 'warn' }, p.banned ? 'Reytingdan chetlatilgan'
        : !p.subscribed ? `Obuna emas, ${p.inviter ? `${p.inviter} taklif qilgan` : "o'zi kirgan"}` : `${p.inviter ? `${p.inviter} taklif qilgan` : "O'zi kirgan"}, ${p.invited} ta do'sti`),
      !p.banned && p.signs.map((sign) => el('small', { class: 'warn' }, sign))),
    el('button', {
      type: 'button',
      class: p.banned ? 'unban small' : 'ban small',
      onclick: action(async () => {
        await send('setBanned', { id: c.id, userId: p.id, banned: !p.banned });
        await load();
        toast(p.banned ? `${p.name} reytingga qaytarildi` : `${p.name} chetlatildi`);
      }),
    }, p.banned ? 'Qaytarish' : 'Chetlatish'));

  async function load() {
    const rows = await send('participants', { id: c.id, query: input.value });
    list.replaceChildren(...(rows.length ? rows.map(personRow) : [el('li', { class: 'card muted' }, 'Hech kim topilmadi.')]));
    askPhotos(rows.map((p) => p.id));
  }
  load().catch((e) => toast(e.message));

  return [
    head('Ishtirokchilar', el('span', { class: 'num' }, String(c.participants))),
    el('form', { class: 'search', role: 'search', onsubmit: action(load) }, icon('search'), input, el('button', { type: 'submit', hidden: true })),
    el('p', { class: 'muted' }, "Ismini bossangiz, kimlarni taklif qilgani ochiladi."),
    list,
  ];
}

// ---------- Kanallar ----------

const joinedText = (s) => `Konkursdan ${s.joined} ta obunachi${s.left ? `, ${s.left} tasi chiqib ketgan` : ''}`;

function chatsPane() {
  const input = el('input', { name: 'chat', placeholder: '@kanal', autocomplete: 'off', required: true });
  const locked = ['active', 'finishing'].includes(data.contest?.status);
  const gained = (id) => {
    const s = data.contest?.channels.find((x) => x.id === id);
    return s && el('small', {}, joinedText(s));
  };
  const toggle = async (c) => {
    if (locked && !await confirmDialog("Obuna majburiyligi olib tashlansinmi? Konkurs tugaguncha qayta yoqib bo'lmaydi.")) return;
    await apply('setRequired', { chatId: c.id, required: !c.required });
  };
  const chat = (c) => el('li', { class: 'racer' }, tile(c.id, c.title),
    el('span', { class: 'grow' }, el('b', {}, c.title),
      el('small', { class: !c.botAdmin && 'warn' }, !c.botAdmin ? 'Bot admin emas.' : `@${c.username}, ${c.required ? 'majburiy' : 'majburiy emas'}`),
      gained(c.id)),
    el('button', {
      type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(c.required), 'aria-label': `${c.title}: obuna majburiy`,
      disabled: locked && !c.required,
      onclick: action(() => toggle(c)),
    }));
  return [
    head('Kanallar'),
    el('p', { class: 'muted' }, "Yoqilgan kanallarga obuna bo'lmagan odam konkursga kira olmaydi."),
    locked && el('p', { class: 'warn', style: 'font-size:15px' }, "Konkurs davom etyapti: yangi majburiy kanal qo'shib bo'lmaydi, u tugagach yoqasiz."),
    data.chats.length > 0 && el('ul', { class: 'racers' }, data.chats.map(chat)),
    el('section', { class: 'card stack' },
      el('h2', {}, "Kanal qo'shish"),
      el('p', { class: 'muted', style: 'margin-top:4px' }, "Botni ochiq kanalingizga admin qiling, kanal shu yerda paydo bo'ladi. Yopiq kanallar ulanmaydi."),
      el('button', {
        type: 'button', class: 'hot wide',
        onclick: () => openTelegram(`https://t.me/${data.bot}?startchannel&admin=post_messages+edit_messages`),
      }, icon('plus'), 'Botni admin qilish'),
      el('form', { onsubmit: action(() => apply('addChat', { chat: input.value }, "Kanal qo'shildi")) },
        field("Bot allaqachon admin bo'lsa, kanal nomini yozing", input),
        el('button', { type: 'submit', class: 'wide', style: 'margin-top:10px' }, "Qo'shish"))),
  ];
}

// ---------- Reklama ----------

function adsPane() {
  const box = el('div', { class: 'page', style: 'padding:0' }, el('div', { class: 'ghost' }));

  function draw(saved) {
    let { enabled } = saved;
    const text = el('textarea', { maxlength: 200, required: true, value: saved.text });
    const url = el('input', { maxlength: 300, autocapitalize: 'none', value: saved.buttonUrl, placeholder: '@kanal yoki https://sayt.uz' });
    const label = el('input', { maxlength: 30, value: saved.buttonText, placeholder: 'Batafsil' });
    const preview = el('div', {});
    const show = () => preview.replaceChildren(adBanner({
      text: text.value.trim() || 'Reklama matni shu yerda turadi', buttonUrl: url.value.trim() && '#', buttonText: label.value.trim(),
    }));
    for (const input of [text, url, label]) input.addEventListener('input', show);
    // Namunadagi tugma hech qayerga olib bormaydi.
    preview.addEventListener('click', (e) => { e.stopPropagation(); }, true);
    show();
    const toggle = el('button', {
      type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(enabled), 'aria-label': "Reklamani ko'rsatish",
      onclick: () => { enabled = !enabled; toggle.setAttribute('aria-checked', String(enabled)); },
    });
    const { stats } = saved;
    const stat = (n, name) => el('div', {}, el('b', {}, String(n)), el('span', {}, name));
    box.replaceChildren(...[preview, stats && el('div', { class: 'stats' },
      stat(stats.app, "ilovada ko'rdi"), stat(stats.bot, "botda ko'rdi"), stat(stats.clicks, 'ilovada bosdi')), stats && el('p', { class: 'muted' },
      "Har bir odam bir marta sanaladi, siz sanalmaysiz. Botdagi tugma bosilganini Telegram bildirmaydi. Matn yoki havola o'zgarsa, hisob noldan boshlanadi."), el('form', {
      class: 'stack',
      onsubmit: action(async () => {
        const ad = await send('saveAd', { text: text.value, buttonUrl: url.value, buttonText: label.value, enabled });
        draw(ad);
        toast(ad.enabled ? "Reklama yoqildi, namunasi botda" : "Saqlandi, reklama o'chiq");
      }),
    },
    el('div', { class: 'racer' }, el('span', { class: 'grow', style: 'padding-left:8px' }, el('b', {}, "Reklamani ko'rsatish"),
      el('small', {}, 'Ilovada va bot javoblarida')), toggle),
    field('Matn', text), field('Havola (shart emas)', url), field('Tugma matni', label),
    el('button', { type: 'submit', class: 'hot wide' }, 'Saqlash'))].filter(Boolean));
  }
  send('ad').then(draw).catch((e) => toast(e.message));

  return [
    head('Reklama'),
    el('p', { class: 'muted' }, 'Hech kimga alohida xabar bormaydi: reklama ilovada banner, botda esa javoblar tagida turadi.'),
    box,
  ];
}

// ---------- Tarix ----------

// Qaytarib bo'lmaydi, shuning uchun so'z yozib tasdiqlanadi.
function openWipe() {
  let withChats = false;
  const submit = el('button', { type: 'submit', class: 'hot wide', disabled: true }, 'Hammasini tozalash');
  const word = el('input', {
    autocomplete: 'off', autocapitalize: 'none', placeholder: 'tozalash',
    oninput: () => { submit.disabled = word.value.trim().toLowerCase() !== 'tozalash'; },
  });
  const toggle = el('button', {
    type: 'button', class: 'switch', role: 'switch', 'aria-checked': 'false', 'aria-label': "Kanallarni ham o'chirish",
    onclick: () => { withChats = !withChats; toggle.setAttribute('aria-checked', String(withChats)); },
  });
  const form = el('form', { class: 'stack' },
    data.contest && el('p', { class: 'warn' }, `“${data.contest.title}” konkursi ham g'oliblarsiz o'chadi.`),
    el('p', {}, "Hamma konkurs, g'oliblar tarixi, ishtirokchilar va ballar o'chadi. Qaytarib bo'lmaydi."),
    el('div', { class: 'racer' }, el('span', { class: 'grow', style: 'padding-left:8px' }, el('b', {}, "Kanallarni ham o'chirish"),
      el('small', {}, "O'chirilsa, qaytadan ulaysiz.")), toggle),
    field('Tasdiqlash uchun “tozalash” deb yozing', word),
    submit);
  const dialog = sheet("Ma'lumotlarni tozalash", form);
  form.addEventListener('submit', action(async () => {
    dialog.close();
    editing = false;
    draft = null;
    await apply('wipe', { confirm: 'tozalash', withChats }, "Ma'lumotlar tozalandi");
  }));
}

const wipeCard = () => el('section', { class: 'card' },
  el('h2', {}, "Ma'lumotlarni tozalash"),
  el('p', { class: 'muted', style: 'margin:4px 0 12px' }, "Sinov konkurslari va ishtirokchilarini o'chirib, botni toza holatdan boshlash uchun."),
  el('button', { type: 'button', class: 'ban wide', onclick: openWipe }, 'Tozalash'));

function historyPane() {
  if (!data.history.length) {
    return [head('Tarix'), el('section', { class: 'card' }, el('h2', {}, "Hali yakunlangan konkurs yo'q"),
      el('p', { class: 'muted' }, "Tugagan konkurslar va g'oliblar shu yerda saqlanadi.")), wipeCard()];
  }
  return [head('Tarix'), data.history.map((c) => el('details', {
    ontoggle: (e) => { if (e.target.open) askPhotos(c.winners.map((w) => w.userId)); },
  },
  el('summary', {}, c.title),
  el('p', { class: 'muted' }, `Yakunlandi: ${showTime(c.endsAt)}`),
  c.winners.length
    ? el('ol', { class: 'lines' }, c.winners.map((w) => el('li', {}, face(w.userId),
      el('span', { class: 'grow' }, `${w.place}. ${w.name}`, el('small', {}, [handle(w), w.prize].filter(Boolean).join(', '))),
      el('span', { class: 'num' }, String(w.score)))))
    : el('p', { class: 'prose' }, "G'olib aniqlanmadi."),
  c.channels.length > 0 && el('div', { class: 'prose' }, el('b', {}, 'Kanallar'),
    c.channels.map((s) => el('p', {}, `${s.title}: +${s.joined} obunachi${s.left ? `, ${s.left} tasi chiqib ketgan` : ''}`))),
  c.endAnnounced === 2 && el('div', { class: 'prose' }, resendButton(c.id, 'end')))), wipeCard()];
}

// ---------- Umumiy ----------

const PANES = {
  contest: ['Konkurs', 'cup', contestPane],
  people: ['Odamlar', 'users', peoplePane],
  chats: ['Kanallar', 'channel', chatsPane],
  ads: ['Reklama', 'megaphone', adsPane],
  history: ['Tarix', 'history', historyPane],
};

function render() {
  askChatPhotos();
  root.replaceChildren(
    el('div', { class: 'page' }, PANES[pane][2]().flat()),
    el('nav', { class: 'dock', 'aria-label': "Boshqaruv bo'limlari" }, Object.entries(PANES).map(([key, [label, image]]) => el('button', {
      type: 'button', 'aria-current': key === pane && 'page', onclick: () => { pane = key; render(); scrollTo(0, 0); },
    }, icon(image), label))),
  );
}
