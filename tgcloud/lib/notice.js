// Konkurs shartlari o'zgarganda ishtirokchilarga shaxsiy xabar. 25 tadan, navbat bilan yuboriladi.
import { api, cache, db, kv, tasks } from 'sdk';
import { MINI_APP_URL } from './config.js';
import { prizeLines } from './announce.js';
import { getContest } from './store.js';
import { alertAdmins } from './telegram.js';
import { esc, formatTime, now, typo } from './util.js';

const BATCH = 25;
const STALE = 120; // shuncha soniya jim tursa, cron davom ettiradi

// notice: { v, base, text }. progress har bir versiyada alohida: eski navbat yangisini buzmaydi.
const noticeKey = (c) => `notice:${c.id}:${c.created_at}`;
const progressKey = (c, v) => `${noticeKey(c)}:${v}`;

const snapshot = (c) => ({ ends_at: c.ends_at, prizes: c.prizes, minimums: c.minimums });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function noticeText(base, c) {
  const time = base.ends_at !== c.ends_at;
  const prizes = !same([base.prizes, base.minimums], [c.prizes, c.minimums]);
  if (!time && !prizes) return null;
  return typo([
    `<b>${esc(c.title)}</b>: konkurs shartlari o'zgardi.`,
    prizes && `<b>Sovrinlar</b>\n${prizeLines(c.prizes, c.minimums)}`,
    `Tugaydi: <b>${formatTime(c.ends_at)}</b> (Toshkent vaqti)${time ? `\nOldin ${formatTime(base.ends_at)} edi.` : ''}`,
    'Taklif qilgan do\'stlaringiz hisobi saqlanib qolgan.',
  ].filter(Boolean).join('\n\n'));
}

async function enqueue(contest, v, after, delay) {
  try {
    await tasks.enqueue('notify', { contestId: contest.id, v, after }, { delay });
  } catch (e) {
    console.warn('xabar navbatga qo\'yilmadi', e.type ?? e.message); // cron davom ettiradi
  }
}

// Vaqt, sovrin yoki shart o'zgargan bo'lsa yuborishni boshlaydi va odamlar sonini qaytaradi, aks holda null.
// Oldingi xabar hali tarqalayotgan bo'lsa, u to'xtaydi: yangisi ikkala o'zgarishni ham aytadi.
export async function notifyChanges(before, contest) {
  const old = await kv.get(noticeKey(contest));
  const running = old && !(await kv.get(progressKey(contest, old.v)))?.done;
  const base = running ? old.base : snapshot(before);
  const text = noticeText(base, contest);
  const v = (old?.v ?? 0) + 1;
  if (text || running) {
    await kv.set(progressKey(contest, v), { after: 0, sent: 0, failed: 0, done: !text, at: now() });
    await kv.set(noticeKey(contest), { v, base, text });
  }
  if (!text) return null;
  await enqueue(contest, v, 0, 0);
  const { n } = await db.get(
    'SELECT count(*) AS n FROM participants WHERE contest_id = :c AND banned = 0', { ':c': contest.id },
  );
  return n;
}

export async function notifyStep({ contestId, v, after }) {
  const contest = await getContest(contestId);
  if (contest?.status !== 'active') return;
  const notice = await kv.get(noticeKey(contest));
  const progress = notice?.v === v ? await kv.get(progressKey(contest, v)) : null;
  if (!progress || progress.done || progress.after !== after) return;
  if (!await cache.add(`${progressKey(contest, v)}:${after}:${progress.at}`, 1, { ttl: 3600 })) return;

  const batch = await db.all(
    `SELECT user_id FROM participants WHERE contest_id = :c AND banned = 0 AND user_id > :after
     ORDER BY user_id LIMIT ${BATCH}`,
    { ':c': contest.id, ':after': after },
  );
  let { sent, failed } = progress;
  let last = after;
  let wait = 0;
  for (const { user_id: id } of batch) {
    try {
      await api.sendMessage({
        chat_id: id,
        text: notice.text,
        parse_mode: 'HTML',
        ...(MINI_APP_URL && { reply_markup: { inline_keyboard: [[{ text: 'Ilovani ochish', web_app: { url: MINI_APP_URL } }]] } }),
      });
      sent += 1;
    } catch (e) {
      if (e.code === 429) { // flood limiti: shu odamdan davom etadi
        wait = Math.min((e.parameters?.retry_after ?? 5) + 1, 3600);
        break;
      }
      failed += 1; // botni bloklagan yoki faqat ilovani ochgan
    }
    last = id;
  }
  const done = !wait && batch.length < BATCH;
  await kv.set(progressKey(contest, v), { after: last, sent, failed, done, at: now() + wait });
  if (!done) return enqueue(contest, v, last, wait || 1);
  await alertAdmins(`notice:${contest.id}:${v}`,
    `Konkurs o'zgarishi haqida xabar ${sent} kishiga yetdi${failed ? `, ${failed} kishiga yetmadi (botni bloklagan yoki hali /start bosmagan)` : ''}.`);
}

// Task yo'qolsa, cron to'xtagan joyidan davom ettiradi.
export async function resumeNotice(contest) {
  const notice = await kv.get(noticeKey(contest));
  const progress = notice && await kv.get(progressKey(contest, notice.v));
  if (!progress || progress.done || progress.at > now() - STALE) return;
  const at = now();
  await kv.set(progressKey(contest, notice.v), { ...progress, at });
  await enqueue(contest, notice.v, progress.after, 0);
}
