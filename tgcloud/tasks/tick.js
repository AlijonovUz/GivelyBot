// Har daqiqa: konkurs holatini vaqtga qarab almashtiradi, qolib ketgan ishlarni davom ettiradi.
import { db, tasks } from 'sdk';
import { now } from '../lib/util.js';
import { getContest, moveContest } from '../lib/store.js';
import { announce } from '../lib/announce.js';

export default async function () {
  const t = now();

  const starting = await db.all(
    "SELECT id FROM contests WHERE status = 'scheduled' AND starts_at <= :t", { ':t': t },
  );
  for (const { id } of starting) await moveContest(id, 'scheduled', 'active');

  const ending = await db.all(
    "SELECT id FROM contests WHERE status = 'active' AND ends_at <= :t", { ':t': t },
  );
  for (const { id } of ending) await moveContest(id, 'active', 'finishing');

  // Task'lar qayta urinmaydi: finalize 3 daqiqa jim tursa, qaytadan navbatga qo'yamiz.
  const stalled = await db.all(
    "SELECT id FROM contests WHERE status = 'finishing' AND finalize_at < :t", { ':t': t - 180 },
  );
  for (const { id } of stalled) await tasks.enqueue('finalize', { contestId: id });

  const toAnnounce = await db.all(
    `SELECT id, status FROM contests WHERE (status = 'active' AND start_announced = 0)
       OR (status = 'finished' AND end_announced = 0)`,
  );
  for (const { id, status } of toAnnounce) {
    await announce(await getContest(id), status === 'active' ? 'start' : 'end');
  }
}
