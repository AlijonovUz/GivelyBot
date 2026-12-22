// Do'stga yuboriladigan tayyor post: rasm, sovrinlar va "Qatnashish" tugmasi. Mini App uni shareMessage bilan ochadi.
import { api, EndpointError } from 'sdk';
import { MINI_APP_URL } from '../lib/config.js';
import { inviteText } from '../lib/announce.js';
import { getActiveContest, getParticipant } from '../lib/store.js';
import { refLink } from '../lib/telegram.js';

export default async function (input, ctx) {
  const userId = ctx.initData.user.id;
  const contest = await getActiveContest();
  const me = contest && await getParticipant(contest.id, userId);
  if (!me?.verified) throw new EndpointError("Avval hamma kanalga obuna bo'ling.");
  const photo = `${MINI_APP_URL}img/start.jpg`;
  const { id } = await api.savePreparedInlineMessage({
    user_id: userId,
    result: {
      type: 'photo',
      id: `c${contest.id}`,
      photo_url: photo,
      thumbnail_url: photo,
      caption: inviteText(contest),
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: 'Qatnashish', url: await refLink(userId) }]] },
    },
    allow_user_chats: true,
    allow_group_chats: true,
    allow_channel_chats: true,
  });
  return { id };
}
