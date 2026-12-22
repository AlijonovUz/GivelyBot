// Bot kanalga admin qilindi yoki admin huquqini yo'qotdi.
import { isAdmin } from '../lib/config.js';
import { esc } from '../lib/util.js';
import { getChat, saveChat } from '../lib/store.js';
import { alertAdmins, syncChat } from '../lib/telegram.js';

export default async function (update) {
  if (update.chat.type === 'private') return;
  const saved = await getChat(update.chat.id);

  if (update.new_chat_member.status === 'administrator') {
    // Begona odam botni o'z kanaliga qo'shsa, ro'yxatga tushmaydi.
    if (!saved && !isAdmin(update.from.id)) return;
    if (await syncChat(update.chat.id) === null && !saved) {
      await alertAdmins(
        `private${update.chat.id}`,
        `<b>${esc(update.chat.title)}</b> ulanmadi. Faqat ochiq (@username bor) kanallarni ulash mumkin.`,
      );
    }
    return;
  }
  if (!saved) return;
  await saveChat({
    chatId: saved.chat_id, title: saved.title, username: saved.username, botAdmin: false, canPost: false,
  });
  if (saved.required) {
    await alertAdmins(
      `lost${saved.chat_id}`,
      `⚠️ Bot <b>${esc(saved.title)}</b> kanalida admin emas. Obunani tekshirib bo'lmaydi.`,
    );
  }
}
