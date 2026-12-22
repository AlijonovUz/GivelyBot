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
    return reply({ text: `Sizning ID: <code>${userId}</code>`, parse_mode: 'HTML' });
  }

  await saveUser(message.from);

  if (command === '/admin' && isAdmin(userId)) {
    return reply(MINI_APP_URL
      ? {
        text: 'Admin panel Mini App ichida, "Boshqaruv" bo\'limida.',
        reply_markup: { inline_keyboard: [[{ text: '⚙️ Boshqaruv', web_app: { url: `${MINI_APP_URL}#admin` } }]] },
      }
      : { text: "Avval lib/config.js faylida MINI_APP_URL ni to'ldiring va push qiling." });
  }
  if (command === '/top') return reply(await topView(userId));

  const { view } = await homeView(userId, command === '/start' ? parseRef(payload) : null);
  return reply(view);
}
