// Bot API ustidagi yordamchilar: obunani tekshirish, kanalni ulash, adminni ogohlantirish.
import { api, cache } from 'sdk';
import { ADMIN_IDS } from './config.js';
import { esc, isMemberStatus } from './util.js';
import { requiredChats, saveChat, setVerified, getChat, getParticipant, getUser } from './store.js';

export async function getBot() {
  const hit = await cache.get('bot');
  if (hit) return hit;
  const me = await api.getMe();
  const bot = { id: me.id, username: me.username };
  await cache.set('bot', bot, { ttl: 86400 });
  return bot;
}

export async function refLink(userId) {
  return `https://t.me/${(await getBot()).username}?start=ref_${userId}`;
}

// Bir xil ogohlantirish soatiga bir martadan ko'p yuborilmaydi.
export async function alertAdmins(key, html) {
  if (!await cache.add(`alert:${key}`, 1, { ttl: 3600 })) return;
  for (const id of ADMIN_IDS) {
    try {
      await api.sendMessage({ chat_id: id, text: html, parse_mode: 'HTML' });
    } catch (e) {
      console.warn('admin xabari yuborilmadi', id, e.description ?? e.message);
    }
  }
}

const NOT_A_MEMBER = /user not found|member not found|participant_id_invalid|user_id_invalid/i;

// 'yes' | 'no' | 'unknown'. unknown = kanal yoki Telegram tomonda muammo.
async function checkMember(chat, userId, limits) {
  try {
    const m = await api.getChatMember({ chat_id: chat.chat_id, user_id: userId });
    return isMemberStatus(m) ? 'yes' : 'no';
  } catch (e) {
    if (e.code === 429) {
      limits.push(e.parameters?.retry_after ?? 5);
      return 'unknown';
    }
    if (NOT_A_MEMBER.test(e.description ?? '')) return 'no';
    await alertAdmins(
      `chat${chat.chat_id}`,
      `⚠️ <b>${esc(chat.title)}</b> kanalida obunani tekshirib bo'lmayapti: `
        + `${esc(e.description ?? e.message)}\nBot kanalda admin ekanini tekshiring.`,
    );
    return 'unknown';
  }
}

// Hamma majburiy kanalni tekshiradi, database'ga yozmaydi.
export async function checkSubscriptions(participant) {
  const chats = await requiredChats(participant.joined_at);
  const results = [];
  const limits = [];
  for (let i = 0; i < chats.length; i += 10) {
    results.push(...await Promise.all(
      chats.slice(i, i + 10).map((c) => checkMember(c, participant.user_id, limits)),
    ));
  }
  return {
    chats,
    missing: chats.filter((_, i) => results[i] === 'no'),
    unknown: chats.filter((_, i) => results[i] === 'unknown'),
    retryAfter: limits.length ? Math.max(...limits) : 0, // Telegram flood limiti, soniyada
  };
}

// Obunani tekshirib, faol konkursda ballni yangilaydi.
export async function refreshParticipant(contest, participant) {
  const check = await checkSubscriptions(participant);
  let changed = false;
  if (check.missing.length > 0) {
    await setVerified(contest.id, participant, false);
  } else if (check.unknown.length === 0) {
    changed = await setVerified(contest.id, participant, true);
  }
  const fresh = await getParticipant(contest.id, participant.user_id);
  if (changed && participant.verified_at == null && fresh.invited_by && !fresh.banned) {
    await notifyInviter(contest.id, fresh.invited_by, fresh.user_id);
  }
  return { ...check, participant: fresh };
}

async function notifyInviter(contestId, inviterId, friendId) {
  const inviter = await getParticipant(contestId, inviterId);
  if (!inviter) return;
  const name = (await getUser(friendId))?.first_name ?? "Do'stingiz";
  try {
    await api.sendMessage({
      chat_id: inviterId,
      text: `🎉 <b>${esc(name)}</b> taklifingiz bilan konkursga qo'shildi!\n\n📊 Ballingiz: <b>${inviter.score}</b>`,
      parse_mode: 'HTML',
    });
  } catch (e) {
    console.warn('taklifchiga xabar yuborilmadi', inviterId, e.description ?? e.message);
  }
}

// Kanalni Telegram'dan o'qib, database'ga yozadi. Bot admin bo'lmasa botAdmin = false.
export async function syncChat(ref) {
  const info = await api.getChat({ chat_id: ref });
  const bot = await getBot();
  const me = await api.getChatMember({ chat_id: info.id, user_id: bot.id });
  const botAdmin = me.status === 'administrator';
  const saved = await getChat(info.id);

  let url = info.username ? `https://t.me/${info.username}` : saved?.url ?? null;
  if (!url && botAdmin && me.can_invite_users) {
    url = (await api.createChatInviteLink({ chat_id: info.id, name: 'Konkurs' })).invite_link;
  }
  await saveChat({
    chatId: info.id,
    title: info.title ?? 'Nomsiz',
    username: info.username,
    url,
    botAdmin,
    // Guruhda admin bot har doim yoza oladi, kanalda alohida huquq kerak.
    canPost: botAdmin && (info.type !== 'channel' || me.can_post_messages === true),
  });
  return getChat(info.id);
}

