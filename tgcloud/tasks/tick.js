// Cron har daqiqa, wake() esa aniq boshlanish/tugash vaqtida ishga tushiradi.
import { advance, wake } from '../lib/lifecycle.js';

export default async function (input) {
  const woke = await advance();
  if (input?.wake && !woke) await wake();
}
