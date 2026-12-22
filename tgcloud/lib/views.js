// Bot chatidagi xabarlar. Mini App ulanmagan bo'lsa ham konkurs to'liq ishlaydi.
import { MINI_APP_URL } from './config.js';
import { esc, formatTime } from './util.js';
import { prizeLines } from './announce.js';
import { refLink, refreshParticipant } from './telegram.js';
import { getActiveContest, getLastFinished, getOpenContest, getRank, getTop, joinContest } from './store.js';

const appRow = () => (MINI_APP_URL
  ? [[{ text: '📱 Ilovani ochish', web_app: { url: MINI_APP_URL } }]]
  : []);

function message(text, rows = []) {
  return {
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [...rows, ...appRow()] },
  };
}

async function noContestView() {
  const open = await getOpenContest();
  if (open?.status === 'scheduled') {
    return message(
      `🎁 <b>${esc(open.title)}</b>\n\n<b>Mukofotlar:</b>\n${prizeLines(open.prizes)}\n\n`
        + `Boshlanishi: <b>${formatTime(open.starts_at)}</b> (Toshkent)\nBoshlanganda /start ni qayta bosing.`,
    );
  }
  if (open) return message("⏳ Konkurs tugadi, g'oliblar aniqlanmoqda.");
  const last = await getLastFinished();
  if (last?.winners?.length) {
    const list = last.winners.map((w) => `${w.place}. ${esc(w.name)}: ${w.score} ta do'st`).join('\n');
    return message(`Hozir faol konkurs yo'q.\n\n<b>${esc(last.title)}</b> g'oliblari:\n${list}`);
  }
  return message("Hozir faol konkurs yo'q. Yangisi boshlanganda kanalda e'lon qilamiz.");
}

// Asosiy ekran: obuna so'rovi yoki havola va natija.
export async function homeView(userId, refId = null) {
  const contest = await getActiveContest();
  if (!contest) return { view: await noContestView(), pending: false };

  const joined = await joinContest(contest.id, userId, refId);
  const { missing, unknown, participant } = await refreshParticipant(contest, joined);

  if (!participant.verified) {
    // Telegram bitta xabarda 100 tagacha tugma ko'rsatadi, qolganlari keyingi tekshiruvda chiqadi.
    const shown = (missing.length ? missing : unknown).slice(0, 90);
    const rows = shown.filter((c) => c.url).map((c) => [{ text: `📢 ${c.title}`, url: c.url }]);
    rows.push([{ text: '✅ Tekshirish', callback_data: 'check' }]);
    const text = missing.length
      ? `🎁 <b>${esc(contest.title)}</b>\n\nQatnashish uchun quyidagi kanallarga obuna bo'ling va "Tekshirish"ni bosing.`
      : "Obunani hozir tekshirib bo'lmadi. Bir daqiqadan keyin qayta urinib ko'ring.";
    return { view: message(text, rows), pending: true };
  }

  const [link, rank] = [await refLink(userId), await getRank(participant)];
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(contest.title)}`;
  const text = [
    `🎁 <b>${esc(contest.title)}</b>`,
    `<b>Mukofotlar:</b>\n${prizeLines(contest.prizes)}`,
    `Taklif qilgan do'stlaringiz: <b>${participant.score}</b>\nO'rningiz: <b>${rank ?? "hali yo'q"}</b>`,
    `Taklif havolangiz:\n${esc(link)}`,
    "Do'stingiz kanaldan chiqib ketsa, ball olib tashlanadi. Qaytsa, tiklanadi.",
    `⏳ Tugash vaqti: ${formatTime(contest.ends_at)} (Toshkent)`,
  ].join('\n\n');
  return {
    pending: false,
    view: message(text, [
      [{ text: '📋 Havolani nusxalash', copy_text: { text: link } }],
      [{ text: '📤 Ulashish', url: share }, { text: '🏆 TOP 10', callback_data: 'top' }],
    ]),
  };
}

export async function topView(userId) {
  const contest = await getActiveContest();
  if (!contest) return noContestView();
  const joined = await joinContest(contest.id, userId, null);
  const [top, rank] = [await getTop(contest.id), await getRank(joined)];
  const list = top.length
    ? top.map((u, i) => `${i + 1}. ${esc(u.first_name)}: <b>${u.score}</b>`).join('\n')
    : "Hali hech kim do'st taklif qilmadi. Birinchi bo'ling!";
  return message(
    `🏆 <b>TOP 10</b>\n\n${list}\n\nSizning o'rningiz: <b>${rank ?? "hali yo'q"}</b>, ball: <b>${joined.score}</b>`,
    [[{ text: '🔄 Yangilash', callback_data: 'top' }, { text: '⬅️ Orqaga', callback_data: 'home' }]],
  );
}
