// Reytingdagi TOP 10 ning profil rasmlari. Boshqa odamning rasmini so'rab bo'lmaydi.
import { getActiveContest, getLastFinished, getOpenContest, getTop } from '../lib/store.js';
import { getPhoto } from '../lib/photo.js';

async function leaders() {
  const contest = await getActiveContest();
  if (contest) return (await getTop(contest.id, 10)).map((u) => ({ key: u.key, userId: u.user_id }));
  if (await getOpenContest()) return [];
  return ((await getLastFinished())?.winners ?? []).slice(0, 10);
}

export default async function () {
  return Promise.all((await leaders()).map(async (u) => ({ key: u.key, photo: await getPhoto(u.userId) })));
}
