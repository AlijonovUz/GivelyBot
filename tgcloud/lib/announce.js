// Kanalga boshlanish va yakun e'lonlari.
import { api, db } from 'sdk';
import { esc, formatTime } from './util.js';
import { alertAdmins, getBot } from './telegram.js';

const MEDALS = ['🥇', '🥈', '🥉'];
const place = (n) => MEDALS[n - 1] ?? `${n}.`;

export function prizeLines(prizes) {
  return prizes.map((p, i) => `${place(i + 1)} ${esc(p || `${i + 1}-o'rin`)}`).join('\n');
}

function startText(c) {
  return [
    `🎁 <b>${esc(c.title)}</b>`,
    c.description && esc(c.description),
    `<b>Mukofotlar:</b>\n${prizeLines(c.prizes)}`,
    `<b>Qanday qatnashiladi:</b>\nTugmani bosing, kanallarga obuna bo'ling va havolangiz orqali do'stlaringizni taklif qiling. Kim ko'p taklif qilsa, o'sha yutadi.`,
    `⏳ Tugash vaqti: <b>${formatTime(c.ends_at)}</b> (Toshkent)`,
  ].filter(Boolean).join('\n\n');
}

function endText(c) {
  const winners = c.winners ?? [];
  const list = winners.map((w) => {
    const name = w.username ? `@${esc(w.username)}` : `<a href="tg://user?id=${w.userId}">${esc(w.name)}</a>`;
    return `${place(w.place)} ${name}, ${w.score} ta do'st${w.prize ? `: ${esc(w.prize)}` : ''}`;
  });
  return [
    `🏁 <b>${esc(c.title)}</b> yakunlandi!`,
    list.length ? `<b>G'oliblar:</b>\n${list.join('\n')}` : "Bu safar hech kim do'st taklif qilmadi, g'olib aniqlanmadi.",
    list.length ? 'Tabriklaymiz! 🎉' : '',
  ].filter(Boolean).join('\n\n');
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
    const bot = await getBot();
    await api.sendMessage({
      chat_id: contest.announce_chat_id,
      text: kind === 'start' ? startText(contest) : endText(contest),
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...(kind === 'start' && {
        reply_markup: {
          inline_keyboard: [[{ text: '🎁 Qatnashish', url: `https://t.me/${bot.username}?start=join` }]],
        },
      }),
    });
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
