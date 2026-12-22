// Majburiy kanallarning rasmi, bir so'rovda 10 tagacha. Boshqa chatning rasmini so'rab bo'lmaydi.
import { requiredChats } from '../lib/store.js';
import { now } from '../lib/util.js';
import { getChatPhoto } from '../lib/photo.js';

export default async function (input) {
  const ids = Array.isArray(input.ids) ? input.ids : [];
  const chats = (await requiredChats(now())).filter((c) => ids.includes(c.chat_id)).slice(0, 10);
  return Promise.all(chats.map(async (c) => ({ key: c.chat_id, photo: await getChatPhoto(c.chat_id) })));
}
