import { api } from 'sdk';
import { isAdmin } from '../lib/config.js';
import { decideWinner } from '../lib/lifecycle.js';
import { getContest, saveUser } from '../lib/store.js';
import { decisionKeyboard } from '../lib/suspects.js';
import { sendWithAd } from '../lib/ads.js';
import { homeView, topView } from '../lib/views.js';

// win:<qadam>:<konkurs>:<odam>. Qadam: ask, ok, ban - faqat tugmalar almashadi; ok!, ban! - qaror.
async function onDecision(query) {
  const [, step, contestId, userId] = query.data.split(':');
  const contest = isAdmin(query.from.id) && await getContest(Number(contestId));
  const message = query.message && { chat_id: query.message.chat.id, message_id: query.message.message_id };
  const answer = (text) => api.answerCallbackQuery({ callback_query_id: query.id, ...(text && { text }) });
  if (!contest || !message) return answer();
  if (contest.status !== 'finishing') {
    await answer('Natija allaqachon e’lon qilingan.');
    return api.editMessageReplyMarkup(message);
  }
  if (!step.endsWith('!')) {
    await answer();
    return api.editMessageReplyMarkup({ ...message, reply_markup: decisionKeyboard(contest, Number(userId), step) });
  }
  const done = await decideWinner(contest.id, Number(userId), step === 'ok!');
  const verdict = step === 'ok!' ? 'Tasdiqlandi.' : 'Chetlatildi.';
  await answer(done ? verdict : 'Natija allaqachon e’lon qilingan.');
  await api.editMessageReplyMarkup(message);
  if (done) await api.sendMessage({ chat_id: message.chat_id, text: verdict, reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } });
}

export default async function (query) {
  if (query.data?.startsWith('win:')) return onDecision(query);
  const userId = query.from.id;
  await saveUser(query.from);

  let view;
  let notice;
  if (query.data === 'top') {
    view = await topView(userId);
  } else {
    const home = await homeView(userId);
    view = home.view;
    if (query.data === 'check' && home.pending) notice = "Obuna hali tasdiqlanmadi.";
  }

  await api.answerCallbackQuery({ callback_query_id: query.id, ...(notice && { text: notice }) });
  if (!query.message) return;
  try {
    await sendWithAd(view, userId, (body) => api.editMessageText({
      chat_id: query.message.chat.id,
      message_id: query.message.message_id,
      ...body,
    }));
  } catch (e) {
    // Matn o'zgarmagan bo'lsa Telegram 400 qaytaradi, bu xato emas.
    if (!/message is not modified/i.test(e.description ?? '')) throw e;
  }
}
