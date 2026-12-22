import { api } from 'sdk';
import { isAdmin, MINI_APP_URL } from '../lib/config.js';
import { parseRef } from '../lib/util.js';
import { saveUser } from '../lib/store.js';
import { homeView, topView } from '../lib/views.js';

export default async function (message) {
  if (message.chat.type !== 'private' || !message.from || message.from.is_bot) return;
  const userId = message.from.id;
  const reply = (body) => api.sendMessage({ chat_id: message.chat.id, ...body });
  const [command, payload] = (message.text ?? '').trim().split(/\s+/);

  if (command === '/id') {
    return reply({ text: `🆔 <b>Sizning ID</b>\n<code>${userId}</code>\n<i>Nusxalash uchun ustiga bosing</i>`, parse_mode: 'HTML' });
  }

  await saveUser(message.from);

  if (command === '/admin' && isAdmin(userId)) {
    return reply(MINI_APP_URL
      ? {
        text: "⚙️ <b>Boshqaruv</b>\n\n<i>Konkurs yaratish, kanallar va ishtirokchilar shu yerda.</i>",
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '⚙️ Boshqaruv', web_app: { url: `${MINI_APP_URL}#admin` } }]] },
      }
      : { text: "⚠️ Avval <code>lib/config.js</code> faylida <code>MINI_APP_URL</code> ni to'ldiring va push qiling.", parse_mode: 'HTML' });
  }
  if (command === '/top') return reply(await topView(userId));

  const { view } = await homeView(userId, command === '/start' ? parseRef(payload) : null);
  return reply(view);
}
