// Mini App'ning asosiy ekrani. input.check = true bo'lsa, obuna majburan qayta tekshiriladi.
import { cache } from 'sdk';
import { isAdmin } from '../lib/config.js';
import { now, parseRef } from '../lib/util.js';
import {
  countParticipants, countPending, getActiveContest, getLastFinished, getOpenContest,
  getRank, getTop, joinContest, requiredChats, saveUser,
} from '../lib/store.js';
import { awards, toPrize } from '../lib/prizes.js';
import { getAd } from '../lib/ads.js';
import { advanceQuietly } from '../lib/lifecycle.js';
import { refLink, refreshParticipant } from '../lib/telegram.js';

const RECHECK_AFTER = 600; // obuna bo'lgan odam 10 daqiqada bir qayta tekshiriladi

const contestView = (c) => c && {
  title: c.title,
  description: c.description,
  startsAt: c.starts_at,
  endsAt: c.ends_at,
  status: c.status,
  prizes: c.prizes,
  minimums: c.minimums,
  winners: c.winners?.map((w) => ({ key: w.key, place: w.place, name: w.name, score: w.score, prize: w.prize })) ?? null,
};

export default async function (input, ctx) {
  const user = ctx.initData.user;
  await saveUser(user);
  await advanceQuietly();
  const ad = await getAd();
  const base = {
    now: now(),
    isAdmin: isAdmin(user.id),
    ad: ad && { id: ad.id, text: ad.text, buttonText: ad.buttonText, buttonUrl: ad.buttonUrl },
  };

  const contest = await getActiveContest();
  if (!contest) {
    const open = await getOpenContest();
    return { ...base, contest: contestView(open), last: open ? null : contestView(await getLastFinished()) };
  }

  let me = await joinContest(contest.id, user.id, parseRef(ctx.initData.start_param));
  let missing = [];
  let unknown = false;
  // Tugmani ketma-ket bosib Bot API limitini yeb qo'ymaslik uchun 3 soniyalik pauza.
  const forced = input.check === true && await cache.add(`check:${user.id}`, 1, { ttl: 3 });
  if (forced || me.checked_at < now() - RECHECK_AFTER) {
    const res = await refreshParticipant(contest, me);
    me = res.participant;
    missing = res.missing;
    unknown = res.unknown.length > 0;
  } else if (!me.verified) {
    missing = await requiredChats(me.joined_at);
  }

  const top = await getTop(contest.id, Math.max(10, contest.winners_count));
  const prizeOf = awards(top, contest);
  // award: hozir tegadigan sovrin o'rni, next: undan yaxshisi (yoki birinchisi) uchun yana nechta do'st kerak.
  const chance = (userId, score) => {
    const award = prizeOf.get(userId) ?? null;
    return { award, next: award === 1 ? null : toPrize(top, contest, userId, score, award ? award - 1 : undefined) };
  };
  return {
    ...base,
    contest: contestView(contest),
    participants: await countParticipants(contest.id),
    subscribed: me.verified === 1,
    unknown,
    channels: me.verified ? [] : missing.map((c) => ({ key: c.chat_id, title: c.title, url: c.url })),
    link: me.verified ? await refLink(user.id) : null,
    me: { score: me.score, rank: await getRank(me), pending: await countPending(contest.id, user.id), banned: me.banned === 1, ...chance(user.id, me.score) },
    top: top.slice(0, 10).map((u) => ({
      key: u.key, name: u.first_name, score: u.score, me: u.user_id === user.id, ...chance(u.user_id, u.score),
    })),
  };
}
