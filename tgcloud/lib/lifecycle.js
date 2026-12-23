// Konkursni vaqtga qarab yurgizadi: boshlash, tugatish, g'oliblarni aniqlash, e'lon.
// advance() uch joydan chaqiriladi, shuning uchun bittasi to'xtasa ham konkurs to'xtamaydi:
//   1. aniq vaqtga qo'yilgan task (wake), 2. har daqiqalik cron, 3. kimdir bot yoki ilovani ochganda.
// Har bir o'tish database'da atomik, bir vaqtda chaqirilsa ham ish bir marta bajariladi.
import { db, tasks } from 'sdk';
import { now } from './util.js';
import {
  getContest, getOpenContest, getTop, moveContest, nextToRecheck, recountAll, setBanned, setVerified,
} from './store.js';
import { checkSubscriptions } from './telegram.js';
import { announce } from './announce.js';
import { awards } from './prizes.js';
import { approveWinner, askAboutWinners, heldWinners } from './suspects.js';

const BATCH = 20;
const DAY = 86000; // task'ni 24 soatdan uzoqqa qo'yib bo'lmaydi

async function enqueue(name, input, options) {
  try {
    await tasks.enqueue(name, input, options);
  } catch (e) {
    console.warn('task navbatga qo\'yilmadi', name, e.type ?? e.message);
  }
}

// Keyingi muhim vaqtga (boshlanish yoki tugash) task qo'yadi. Uzoq bo'lsa, kuniga bir marta yangilanadi.
export async function wake() {
  const c = await getOpenContest();
  if (!c || c.status === 'finishing') return;
  const target = c.status === 'scheduled' ? c.starts_at : c.ends_at;
  await enqueue('tick', { wake: true }, { delay: Math.min(Math.max(target - now(), 1), DAY) });
}

// true qaytsa, keyingi vaqt uchun task allaqachon qo'yilgan.
export async function advance() {
  let woke = false;
  const t = now();
  const work = await db.all(
    `SELECT id, status, starts_at, ends_at, finalize_at, start_announced, end_announced FROM contests
     WHERE (status = 'scheduled' AND starts_at <= :t) OR (status = 'active' AND (ends_at <= :t OR start_announced = 0))
       OR status = 'finishing' OR (status = 'finished' AND end_announced = 0)`,
    { ':t': t },
  );
  for (const row of work) {
    let { status } = row;
    if (status === 'scheduled') {
      if (await moveContest(row.id, 'scheduled', 'active')) {
        await wake();
        woke = true;
      }
      status = 'active';
    }
    if (status === 'active' && row.start_announced === 0) await announce(await getContest(row.id), 'start');
    if (status === 'active' && row.ends_at <= t) {
      await moveContest(row.id, 'active', 'finishing');
      status = 'finishing';
    }
    if (status === 'finishing') {
      // Bir daqiqa jim turgan bo'lsa, tekshiruvni faqat bitta chaqiruv davom ettiradi.
      const claim = await db.run(
        "UPDATE contests SET finalize_at = :t WHERE id = :id AND status = 'finishing' AND finalize_at < :old",
        { ':t': t, ':id': row.id, ':old': t - 60 },
      );
      if (claim.rowsAffected === 1) await finalizeStep(row.id);
    }
    if (status === 'finished') await announce(await getContest(row.id), 'end');
  }
  return woke;
}

// Foydalanuvchi so'rovi ichida: e'londagi xato ekranni buzmasin.
export async function advanceQuietly() {
  try {
    await advance();
  } catch (e) {
    console.error('advance', e);
  }
}

// Yakuniy tekshiruvning bir bo'lagi. TOP N ichida tekshirilmagan odam qolmaganda natija qat'iy bo'ladi.
export async function finalizeStep(contestId, recounted = false) {
  const contest = await getContest(contestId);
  if (contest?.status !== 'finishing') return;
  await db.run('UPDATE contests SET finalize_at = :t WHERE id = :id', { ':t': now(), ':id': contest.id });
  if (!recounted) await recountAll(contest.id);

  const batch = await nextToRecheck(contest, BATCH);
  let delay = 1;
  for (const p of batch) {
    const { missing, retryAfter } = await checkSubscriptions(p);
    if (retryAfter) {
      delay = Math.min(retryAfter + 1, 3600); // flood limiti: qolganini keyinroq davom ettiramiz
      break;
    }
    // Tekshirib bo'lmagan odam oxirgi ma'lum holatida qoladi.
    await setVerified(contest.id, p, missing.length === 0, 'finishing');
  }
  if (batch.length > 0 && (await nextToRecheck(contest, 1)).length > 0) {
    await enqueue('finalize', { contestId: contest.id, recounted: true }, { delay });
    return;
  }

  // Belgisi bor g'olibni admin tasdiqlamaguncha natija chiqmaydi. Cron har daqiqa qayta qaraydi.
  const held = await heldWinners(contest);
  if (held.length) {
    await askAboutWinners(contest, held);
    return;
  }

  const top = await getTop(contest.id, contest.winners_count);
  const prizeOf = awards(top, contest);
  const winners = top.filter((u) => prizeOf.has(u.user_id)).map((u) => ({
    place: prizeOf.get(u.user_id),
    key: u.key,
    userId: u.user_id,
    name: u.first_name,
    username: u.username,
    score: u.score,
    prize: contest.prizes[prizeOf.get(u.user_id) - 1] ?? '',
  }));
  const done = await db.run(
    "UPDATE contests SET status = 'finished', winners = :w WHERE id = :id AND status = 'finishing'",
    { ':w': JSON.stringify(winners), ':id': contest.id },
  );
  if (done.rowsAffected === 1) await announce(await getContest(contest.id), 'end');
}

// Admin qarori: tasdiqlash yoki chetlatish. Boshqa savol qolmasa, natija darrov e'lon qilinadi.
export async function decideWinner(contestId, userId, approve) {
  const contest = await getContest(contestId);
  if (contest?.status !== 'finishing') return false;
  if (approve) await approveWinner(contest, userId);
  else if (!await setBanned(contest.id, userId, true)) return false;
  await finalizeStep(contest.id);
  return true;
}
