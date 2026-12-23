// Cron har daqiqa, wake() esa aniq boshlanish/tugash vaqtida ishga tushiradi.
import { advance, wake } from '../lib/lifecycle.js';
import { getActiveContest } from '../lib/store.js';
import { alertSuspects } from '../lib/suspects.js';
import { resumeNotice } from '../lib/notice.js';

export default async function (input) {
  const woke = await advance();
  if (input?.wake && !woke) await wake();
  const contest = await getActiveContest();
  if (!contest) return;
  await alertSuspects(contest);
  await resumeNotice(contest);
}
