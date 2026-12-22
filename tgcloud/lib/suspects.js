// Shubhali o'sish belgilari. Bot hech kimni o'zi chetlatmaydi, qarorni admin qiladi.
import { cache, db } from 'sdk';
import { list, quiet } from './stats.js';
import { getTop } from './store.js';
import { alertAdmins } from './telegram.js';
import { esc } from './util.js';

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
