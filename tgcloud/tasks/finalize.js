// Yakuniy tekshiruv. Bo'lib-bo'lib ishlaydi: har safar bir guruh odam, keyin o'zini navbatga qo'yadi.
// TOP N ichida tekshirilmagan odam qolmaganda natija qat'iy bo'ladi.
import { db, tasks } from 'sdk';
import { now } from '../lib/util.js';
import { getContest, getTop, nextToRecheck, recountAll, setVerified } from '../lib/store.js';
import { checkSubscriptions } from '../lib/telegram.js';
import { announce } from '../lib/announce.js';

const BATCH = 20;

export default async function (input) {
  const contest = await getContest(input.contestId);
  if (contest?.status !== 'finishing') return;
  await db.run('UPDATE contests SET finalize_at = :t WHERE id = :id', { ':t': now(), ':id': contest.id });
  if (!input.recounted) await recountAll(contest.id);

  const batch = await nextToRecheck(contest, BATCH);
  if (batch.length > 0) {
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
    await tasks.enqueue('finalize', { contestId: contest.id, recounted: true }, { delay });
    return;
  }

  const winners = (await getTop(contest.id, contest.winners_count)).map((u, i) => ({
    place: i + 1,
    key: u.key,
    userId: u.user_id,
    name: u.first_name,
    username: u.username,
    score: u.score,
    prize: contest.prizes[i] ?? '',
  }));
  const done = await db.run(
    "UPDATE contests SET status = 'finished', winners = :w WHERE id = :id AND status = 'finishing'",
    { ':w': JSON.stringify(winners), ':id': contest.id },
  );
  if (done.rowsAffected === 1) await announce(await getContest(contest.id), 'end');
}
