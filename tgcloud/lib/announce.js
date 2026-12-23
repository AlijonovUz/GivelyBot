// Kanalga boshlanish va yakun e'lonlari.
import { api, db, kv } from 'sdk';
import { MINI_APP_URL } from './config.js';
import { getTop } from './store.js';
import { esc, formatTime, typo } from './util.js';
import { alertAdmins, getBot } from './telegram.js';

const MEDALS = ['🥇', '🥈', '🥉'];
export const place = (n) => MEDALS[n - 1] ?? `${n}.`;

export function prizeLines(prizes, minimums = []) {
  return prizes.map((p, i) => `${place(i + 1)} ${esc(p || `${i + 1}-o'rin`)}${minimums[i] ? ` (kamida ${minimums[i]} ta do'st)` : ''}`).join('\n');
}

// Do'stga boradigan post matni. Rasm osti 1024 belgidan oshmasin, shuning uchun 3 ta sovrin yetadi.
export function inviteText(c) {
  const rest = c.prizes.length - 3;
  return typo([
    `🎁 <b>${esc(c.title)}</b>`,
    `<b>Sovrinlar</b>\n${prizeLines(c.prizes.slice(0, 3), c.minimums)}${rest > 0 ? `\nva yana ${rest} ta sovrin` : ''}`,
    `Do'stlaringizni taklif qiling va yuting.\nTugaydi: <b>${formatTime(c.ends_at)}</b> (Toshkent vaqti)`,
  ].join('\n\n'));
}

function startText(c) {
  return [
    `🎁 <b>${esc(c.title)}</b> boshlandi!`,
    // Uzun tavsif yig'ilgan holda turadi, bossa ochiladi.
    c.description && (c.description.length > 300
      ? `<blockquote expandable>${esc(c.description)}</blockquote>` : esc(c.description)),
    `<b>Sovrinlar</b>\n${prizeLines(c.prizes, c.minimums)}`,
    "<b>Qanday qatnashiladi?</b>\n1. Pastdagi tugmani bosing.\n2. Kanallarga obuna bo'ling.\n"
      + "3. Havolangizni do'stlaringizga yuboring.",
    "Kim ko'p do'st taklif qilsa, o'sha yutadi.",
    `Tugaydi: <b>${formatTime(c.ends_at)}</b> (Toshkent vaqti)`,
  ].filter(Boolean).join('\n\n');
}

function endText(c) {
  const winners = c.winners ?? [];
  const list = winners.map((w) => {
    const name = w.username ? `@${esc(w.username)}` : `<a href="tg://user?id=${w.userId}">${esc(w.name)}</a>`;
    return `${place(w.place)} ${name}, ${w.score} ta do'st${w.prize ? `: ${esc(w.prize)}` : ''}`;
  });
  return [
    `🏆 <b>${esc(c.title)}</b> yakunlandi!`,
    list.length
      ? `<b>${list.length === 1 ? "G'olib" : "G'oliblar"}</b>\n${list.join('\n')}`
      : c.minimums.some(Boolean) ? "Bu safar hech kim sovrin shartini bajarmadi, g'olib aniqlanmadi."
        : "Bu safar hech kim do'st taklif qilmadi, g'olib aniqlanmadi.",
    list.length ? 'Tabriklaymiz!' : '',
  ].filter(Boolean).join('\n\n');
}

// Post tepasidagi rasm havola preview'i orqali chiqadi: shunda matn 1024 belgi bilan cheklanmaydi.
async function post(contest, kind) {
  const bot = await getBot();
  const start = kind === 'start';
  return {
    text: typo(start ? startText(contest) : endText(contest)),
    parse_mode: 'HTML',
    link_preview_options: MINI_APP_URL
      ? { url: `${MINI_APP_URL}img/${start ? 'start' : 'end'}.jpg`, prefer_large_media: true, show_above_text: true }
      : { is_disabled: true },
    reply_markup: {
      inline_keyboard: [[{
        text: start ? 'Qatnashish' : "Natijalarni ko‘rish",
        url: `https://t.me/${bot.username}?start=join`,
      }]],
    },
  };
}

// Admin kanalga chiqadigan postlarni oldindan ko'radi. Hali g'olib yo'q bo'lsa, namuna ism turadi.
export async function sendPreview(contest, userId) {
  const top = await getTop(contest.id, contest.winners_count);
  const winners = contest.prizes.map((prize, i) => ({
    place: i + 1,
    userId: top[i]?.user_id ?? userId,
    username: top[i]?.username ?? null,
    name: top[i]?.first_name ?? "G'olib ismi",
    score: Math.max(top[i]?.score ?? contest.prizes.length - i, contest.minimums[i]),
    prize,
  }));
  await api.sendMessage({ chat_id: userId, parse_mode: 'HTML', text: "<b>Namuna.</b> Kanalga boshlanganda va tugaganda shu postlar o‘zi chiqadi." });
  await api.sendMessage({ chat_id: userId, ...await post(contest, 'start') });
  await api.sendMessage({ chat_id: userId, ...await post({ ...contest, winners }, 'end') });
}

// ---------- Kanaldagi boshlanish postini yangilash ----------

// Post raqami kv'da: { chatId, messageId, pinned }. Kanal keyin almashtirilsa ham o'sha post tahrirlanadi.
const postKey = (c) => `post:${c.id}:${c.created_at}`;
export const getStartPost = (contest) => kv.get(postKey(contest));

async function editStartPost(contest, { chatId, messageId }) {
  try {
    await api.editMessageText({ chat_id: chatId, message_id: messageId, ...await post(contest, 'start') });
  } catch (e) {
    if (!/message is not modified/i.test(e.description ?? '')) throw e;
  }
}

// 'ok' | 'unknown' (post raqami saqlanmagan) | 'failed'. Konkurs allaqachon saqlangan, xato uni bekor qilmaydi.
export async function refreshStartPost(contest) {
  try {
    const saved = await getStartPost(contest);
    if (!saved) return 'unknown';
    await editStartPost(contest, saved);
    return 'ok';
  } catch (e) {
    console.warn('post tahrirlanmadi', e.description ?? e.message);
    return 'failed';
  }
}

// Postni kanal tepasiga qadaydi. Botga kanalda "Xabarlarni tahrirlash" huquqi kerak.
export async function pinStartPost(contest) {
  const saved = await getStartPost(contest);
  if (!saved) return false;
  try {
    await api.pinChatMessage({ chat_id: saved.chatId, message_id: saved.messageId, disable_notification: true });
    await kv.set(postKey(contest), { ...saved, pinned: true });
    return true;
  } catch (e) {
    console.warn('post qadalmadi', e.description ?? e.message);
    await alertAdmins(`pin${contest.id}`,
      '⚠️ Konkurs posti kanalga qadalmadi. Kanal sozlamalarida botga “Xabarlarni tahrirlash” huquqini bering, keyin “Boshqaruv” → “Konkurs” bo\'limida “Postni qadash” tugmasini bosing.')
      .catch(() => {});
    return false;
  }
}

// Konkurs tugasa yoki bekor qilinsa, eski post tepada qolib ketmaydi.
export async function unpinStartPost(contest) {
  try {
    const saved = await getStartPost(contest);
    if (!saved?.pinned) return;
    await api.unpinChatMessage({ chat_id: saved.chatId, message_id: saved.messageId });
    await kv.set(postKey(contest), { ...saved, pinned: false });
  } catch (e) {
    console.warn('post qadoqdan olinmadi', e.description ?? e.message);
  }
}

// Raqami saqlanmagan postni havolasi orqali ulaydi. Begona post ustidan yozib yubormaslik uchun avval
// uni adminga forward qilib o'qiydi: shu konkurs boshlangandan keyin chiqqan boshlanish posti bo'lishi shart.
export async function linkStartPost(contest, chatId, messageId, adminId) {
  const copy = await api.forwardMessage({
    chat_id: adminId, from_chat_id: chatId, message_id: messageId, disable_notification: true,
  });
  try {
    await api.deleteMessage({ chat_id: adminId, message_id: copy.message_id });
  } catch (e) {
    console.warn('nusxa o\'chirilmadi', e.description ?? e.message);
  }
  if (!/^🎁 [^]+? boshlandi!/u.test(copy.text ?? '') || !(copy.forward_origin?.date >= contest.starts_at)) return false;
  await editStartPost(contest, { chatId, messageId });
  await kv.set(postKey(contest), { chatId, messageId });
  await pinStartPost(contest);
  return true;
}

const MAX_ATTEMPTS = 5;

// kind: 'start' | 'end'. Avval belgilab, keyin yuboradi: ikki marta e'lon chiqmaydi.
export async function announce(contest, kind) {
  const flag = kind === 'start' ? 'start_announced' : 'end_announced';
  const tries = kind === 'start' ? 'start_attempts' : 'end_attempts';
  const claim = await db.run(
    `UPDATE contests SET ${flag} = 1, ${tries} = ${tries} + 1 WHERE id = :id AND ${flag} = 0`,
    { ':id': contest.id },
  );
  if (claim.rowsAffected === 0) return false;

  try {
    const chatId = contest.announce_chat_id;
    const sent = await api.sendMessage({ chat_id: chatId, ...await post(contest, kind) });
    if (kind === 'start') {
      // Post chiqib bo'ldi: raqamini saqlashdagi xato uni qayta yubortirmasin.
      try {
        await kv.set(postKey(contest), { chatId, messageId: sent.message_id });
        await pinStartPost(contest);
      } catch (e) {
        console.warn('post raqami saqlanmadi', e.message);
      }
    } else {
      await unpinStartPost(contest);
    }
    return true;
  } catch (e) {
    await db.run(
      `UPDATE contests SET ${flag} = CASE WHEN ${tries} >= ${MAX_ATTEMPTS} THEN 2 ELSE 0 END WHERE id = :id`,
      { ':id': contest.id },
    );
    await alertAdmins(
      `announce${contest.id}${kind}`,
      `⚠️ <b>${esc(contest.title)}</b> e'loni kanalga yuborilmadi: ${esc(e.description ?? e.message)}`,
    );
    return false;
  }
}

// Admin "Qayta yuborish"ni bosganda.
export async function resendAnnouncement(contest, kind) {
  const flag = kind === 'start' ? 'start_announced' : 'end_announced';
  const tries = kind === 'start' ? 'start_attempts' : 'end_attempts';
  await db.run(`UPDATE contests SET ${flag} = 0, ${tries} = 0 WHERE id = :id`, { ':id': contest.id });
  return announce(contest, kind);
}
