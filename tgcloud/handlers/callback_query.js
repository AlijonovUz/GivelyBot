import { api } from 'sdk';
import { saveUser } from '../lib/store.js';
import { sendWithAd } from '../lib/ads.js';
import { homeView, topView } from '../lib/views.js';

export default async function (query) {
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
