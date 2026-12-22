// Mini App banneri ko'rindi yoki bosildi.
import { getAd } from '../lib/ads.js';
import { trackAd } from '../lib/stats.js';

export default async function (input, ctx) {
  const ad = await getAd();
  if (ad && input.id === ad.id) await trackAd(ad.id, ctx.initData.user.id, input.click === true ? 'click' : 'app');
  return true;
}
