import { api } from 'sdk';
import { isAdmin, MINI_APP_URL } from '../lib/config.js';
import { parseRef } from '../lib/util.js';
import { saveUser } from '../lib/store.js';
import { sendWithAd } from '../lib/ads.js';
import { homeView, topView } from '../lib/views.js';

export default async function (message) {
  if (message.chat.type !== 'private' || !message.from || message.from.is_bot) return;
  const userId = message.from.id;
  const reply = (body) => api.sendMessage({ chat_id: message.chat.id, ...body });
  const [command, payload] = (message.text ?? '').trim().split(/\s+/);

  if (command === '/id') {
    return reply({ text: `Sizning ID raqamingiz: <code>${userId}</code>`, parse_mode: 'HTML' });
  }

  await saveUser(message.from);

  if (command === '/admin' && isAdmin(userId)) {
    return reply(MINI_APP_URL
      ? {
        text: "Konkurs yaratish, kanallar va ishtirokchilar shu yerda.",
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: 'Boshqaruv', web_app: { url: `${MINI_APP_URL}#admin` } }]] },
      }
      : { text: "Avval <code>lib/config.js</code> faylida <code>MINI_APP_URL</code> ni to‘ldiring va push qiling.", parse_mode: 'HTML' });
  }
  if (command === '/top') return sendWithAd(await topView(userId), userId, reply);

  const { view } = await homeView(userId, command === '/start' ? parseRef(payload) : null);
  return sendWithAd(view, userId, reply);
}
