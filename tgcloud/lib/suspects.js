// Shubhali o'sish belgilari. Bot hech kimni o'zi chetlatmaydi, qarorni admin qiladi.
import { api, cache, db, kv } from 'sdk';
import { ADMIN_IDS, MINI_APP_URL } from './config.js';
import { awards } from './prizes.js';
import { list, quiet } from './stats.js';
import { getTop } from './store.js';
import { alertAdmins } from './telegram.js';
import { esc, typo } from './util.js';

const WINDOW = 600; // 10 daqiqa
const BURST = 20; // shu vaqt ichida shuncha do'st kelsa
const MIN_FRIENDS = 10; // kam do'stda ulush hech narsani bildirmaydi
const NO_USERNAME = 0.8;

// Map: taklifchi id -> ["10 daqiqada 34 ta do'st", ...]. Bu isbot emas, tekshirib ko'rish uchun belgi.
export async function warningSigns(contestId, userIds) {
  const rows = await quiet(() => db.all(
    `SELECT id, count(*) AS n, max(near) AS burst, sum(username IS NULL) AS anonymous FROM (
       SELECT p.invited_by AS id, u.username, count(*) OVER (PARTITION BY p.invited_by ORDER BY p.verified_at
         RANGE BETWEEN ${WINDOW} PRECEDING AND CURRENT ROW) AS near
       FROM participants p JOIN users u ON u.id = p.user_id
       WHERE p.contest_id = :c AND p.verified = 1 AND p.banned = 0 AND p.invited_by IN (${list(userIds)}))
     GROUP BY id`,
    { ':c': contestId },
  ), []);
  const signs = new Map();
  for (const r of rows) {
    const found = [
      r.burst >= BURST && `10 daqiqada ${r.burst} ta do'st`,
      r.n >= MIN_FRIENDS && r.anonymous / r.n >= NO_USERNAME && `${r.n} ta do'stdan ${r.anonymous} tasida username yo'q`,
    ].filter(Boolean);
    if (found.length) signs.set(r.id, found);
  }
  return signs;
}

// Yuqoridagilarda belgi paydo bo'lsa, adminga har bir odam haqida bir marta xabar boradi.
export const alertSuspects = (contest) => quiet(async () => {
  if (!await cache.add('suspects', 1, { ttl: 300 })) return;
  const top = await getTop(contest.id, Math.max(10, contest.winners_count));
  const signs = await warningSigns(contest.id, top.map((u) => u.user_id));
  const fresh = [];
  for (const u of top) {
    if (signs.has(u.user_id) && await cache.add(`suspect:${contest.id}:${u.user_id}`, 1, { ttl: 2592000 })) fresh.push(u);
  }
  if (!fresh.length) return;
  await alertAdmins(`suspects:${contest.id}:${fresh[0].user_id}`, [
    '<b>Tekshirib ko\'ring</b>',
    ...fresh.map((u) => `${esc(u.first_name)}, ${u.score} ta do'st\n${esc(signs.get(u.user_id).join(', '))}`),
    "Bu isbot emas: havolasini katta guruhga tashlagan odamda ham shunday bo'ladi. Do'stlarini “Boshqaruv” → “Odamlar” bo'limida ko'ring.",
  ].join('\n\n'));
});

// ---------- Natijani ushlab turish ----------
// Sovrinli o'rinda belgisi bor odam bo'lsa, konkurs 'finishing' holatida qoladi va admin qarorini kutadi.

const approvedKey = (c, userId) => `approved:${c.id}:${c.created_at}:${userId}`;
export const approveWinner = (contest, userId) => kv.set(approvedKey(contest, userId), 1);

// Admin hali tasdiqlamagan, belgisi bor g'oliblar. Sovrin tegmaydigan odam haqida so'ralmaydi.
export async function heldWinners(contest) {
  const top = await getTop(contest.id, contest.winners_count);
  const signs = await warningSigns(contest.id, top.map((u) => u.user_id));
  if (!signs.size) return [];
  const prizeOf = awards(top, contest);
  const held = top.filter((u) => prizeOf.has(u.user_id)).map((u) => ({
    place: prizeOf.get(u.user_id), id: u.user_id, name: u.first_name, username: u.username, score: u.score,
    prize: contest.prizes[prizeOf.get(u.user_id) - 1] ?? '', signs: signs.get(u.user_id) ?? [],
  })).filter((u) => u.signs.length);
  const approved = await Promise.all(held.map((u) => kv.get(approvedKey(contest, u.id))));
  return held.filter((_, i) => !approved[i]);
}

const button = (text, contest, step, userId) => ({ text, callback_data: `win:${step}:${contest.id}:${userId}` });

// Avval savol, keyin tasdiq: qaror kanalga post chiqaradi, uni qaytarib bo'lmaydi.
export function decisionKeyboard(contest, userId, step) {
  if (step === 'ok' || step === 'ban') {
    return { inline_keyboard: [
      [button(step === 'ok' ? 'Ha, tasdiqlayman' : 'Ha, chetlatilsin', contest, `${step}!`, userId)],
      [button('Orqaga', contest, 'ask', userId)],
    ] };
  }
  return { inline_keyboard: [
    [button('Tasdiqlash', contest, 'ok', userId), button('Chetlatish', contest, 'ban', userId)],
    ...(MINI_APP_URL ? [[{ text: 'Do‘stlarini ko‘rish', web_app: { url: `${MINI_APP_URL}#admin` } }]] : []),
  ] };
}

// Javob bo'lmasa, har 6 soatda eslatadi.
export async function askAboutWinners(contest, held) {
  for (const w of held) {
    if (!await cache.add(`hold:${contest.id}:${w.id}`, 1, { ttl: 21600 })) continue;
    const text = typo([
      `<b>${esc(contest.title)}</b> tugadi, lekin g'oliblar hali e'lon qilinmadi: ${w.place}-o'rindagi odamni tekshirib ko'ring.`,
      `<b>${esc(w.name)}</b>${w.username ? ` (@${esc(w.username)})` : ''}, ${w.score} ta do'st${w.prize ? `\nSovrin: ${esc(w.prize)}` : ''}`,
      `${esc(w.signs.join(', '))}. Bu isbot emas.`,
      "Tasdiqlasangiz, o'rnida qoladi. Chetlatsangiz, o'rni keyingi odamga o'tadi. Shundan keyin natija kanalga o'zi chiqadi.",
    ].join('\n\n'));
    for (const id of ADMIN_IDS) {
      try {
        await api.sendMessage({ chat_id: id, text, parse_mode: 'HTML', reply_markup: decisionKeyboard(contest, w.id) });
      } catch (e) {
        console.warn('admin savoli yuborilmadi', id, e.description ?? e.message);
      }
    }
  }
}
