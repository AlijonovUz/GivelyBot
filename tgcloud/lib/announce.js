// Kanalga boshlanish va yakun e'lonlari.
import { api, db } from 'sdk';
import { MINI_APP_URL } from './config.js';
import { getTop } from './store.js';
import { esc, formatTime } from './util.js';
import { alertAdmins, getBot } from './telegram.js';

const MEDALS = ['🥇', '🥈', '🥉'];
export const place = (n) => MEDALS[n - 1] ?? `${n}.`;

export function prizeLines(prizes) {
  return prizes.map((p, i) => `${place(i + 1)} ${esc(p || `${i + 1}-o'rin`)}`).join('\n');
}

function startText(c) {
  return [
    `🎁 <b>${esc(c.title)}</b>\n<i>Konkurs boshlandi!</i>`,
    c.description && (c.description.length > 300
      ? `<blockquote expandable>${esc(c.description)}</blockquote>` : esc(c.description)),
    `🏆 <b>Sovrinlar</b>\n<blockquote>${prizeLines(c.prizes)}</blockquote>`,
    "📌 <b>Qanday qatnashiladi</b>\n1. Pastdagi <b>Qatnashish</b> tugmasini bosing\n2. Kanallarga obuna bo'ling\n"
      + "3. Havolangizni do'stlaringizga yuboring\n\n<u>Kim ko'p do'st taklif qilsa, o'sha yutadi.</u>",
    `⏳ Tugaydi: <b>${formatTime(c.ends_at)}</b> <i>(Toshkent vaqti)</i>`,
  ].filter(Boolean).join('\n\n');
}

function endText(c) {
  const winners = c.winners ?? [];
  const list = winners.map((w) => {
    const name = w.username ? `@${esc(w.username)}` : `<a href="tg://user?id=${w.userId}">${esc(w.name)}</a>`;
    return `${place(w.place)} <b>${name}</b>, ${w.score} ta do'st${w.prize ? `\n🎁 <i>${esc(w.prize)}</i>` : ''}`;
  });
  return [
    `🏁 <b>${esc(c.title)}</b>\n<i>Konkurs yakunlandi!</i>`,
    list.length
      ? `🏆 <b>${list.length === 1 ? "G'olib" : "G'oliblar"}</b>\n<blockquote>${list.join('\n\n')}</blockquote>`
      : "<i>Bu safar hech kim do'st taklif qilmadi, g'olib aniqlanmadi.</i>",
    list.length ? '🎉 <b>Tabriklaymiz!</b>\n<i>Qatnashgan hammaga rahmat.</i>' : '',
  ].filter(Boolean).join('\n\n');
}

// Post tepasidagi rasm havola preview'i orqali chiqadi: shunda matn 1024 belgi bilan cheklanmaydi.
async function post(contest, kind) {
  const bot = await getBot();
  const start = kind === 'start';
  return {
    text: start ? startText(contest) : endText(contest),
    parse_mode: 'HTML',
    link_preview_options: MINI_APP_URL
      ? { url: `${MINI_APP_URL}img/${start ? 'start' : 'end'}.jpg`, prefer_large_media: true, show_above_text: true }
      : { is_disabled: true },
    reply_markup: {
      inline_keyboard: [[{
        text: start ? '🎁 Qatnashish' : "🏆 Natijalarni ko'rish",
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
    score: top[i]?.score ?? contest.prizes.length - i,
    prize,
  }));
  await api.sendMessage({ chat_id: userId, parse_mode: 'HTML', text: "👇 <b>Namuna</b>\n<i>Kanalga boshlanganda va tugaganda shu postlar o'zi chiqadi.</i>" });
  await api.sendMessage({ chat_id: userId, ...await post(contest, 'start') });
  await api.sendMessage({ chat_id: userId, ...await post({ ...contest, winners }, 'end') });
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
    await api.sendMessage({ chat_id: contest.announce_chat_id, ...await post(contest, kind) });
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
