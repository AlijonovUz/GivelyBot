// Bot chatidagi xabarlar. Mini App ulanmagan bo'lsa ham konkurs to'liq ishlaydi.
import { MINI_APP_URL } from './config.js';
import { esc, formatTime } from './util.js';
import { advanceQuietly } from './lifecycle.js';
import { place, prizeLines } from './announce.js';
import { refLink, refreshParticipant } from './telegram.js';
import { countPending, getActiveContest, getLastFinished, getOpenContest, getRank, getTop, getUser, joinContest } from './store.js';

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

const quote = (text) => `<blockquote>${text}</blockquote>`;

async function noContestView() {
  const open = await getOpenContest();
  if (open?.status === 'scheduled') {
    return message([
      `🎁 <b>${esc(open.title)}</b>\n<i>Tez orada boshlanadi</i>`,
      `🏆 <b>Sovrinlar</b>\n${quote(prizeLines(open.prizes))}`,
      `🗓 Boshlanishi: <b>${formatTime(open.starts_at)}</b>`,
      '<i>Boshlanganda /start ni qayta bosing.</i>',
    ].join('\n\n'));
  }
  if (open) return message("⏳ <b>Konkurs tugadi</b>\n\n<i>Obunalar qayta tekshirilyapti, g'oliblar tez orada e'lon qilinadi.</i>");
  const last = await getLastFinished();
  if (last?.winners?.length) {
    const list = last.winners.map((w) => `${place(w.place)} <b>${esc(w.name)}</b>, ${w.score} ta do'st`).join('\n');
    return message([
      "😴 <b>Hozir faol konkurs yo'q</b>",
      `🏆 <b>${esc(last.title)}</b> ${last.winners.length === 1 ? "g'olibi" : "g'oliblari"}\n${quote(list)}`,
      "<i>Yangi konkurs boshlanganda kanalda e'lon qilamiz.</i>",
    ].join('\n\n'));
  }
  return message("😴 <b>Hozir faol konkurs yo'q</b>\n\n<i>Yangisi boshlanganda kanalda e'lon qilamiz.</i>");
}

// Asosiy ekran: obuna so'rovi yoki havola va natija.
export async function homeView(userId, refId = null) {
  await advanceQuietly();
  const contest = await getActiveContest();
  if (!contest) return { view: await noContestView(), pending: false };

  const joined = await joinContest(contest.id, userId, refId);
  const { missing, unknown, participant } = await refreshParticipant(contest, joined);

  // Taklif hisoblandimi yoki yo'qmi, odam darrov bilsin.
  const inviter = refId && participant.invited_by ? await getUser(participant.invited_by) : null;
  const refNote = !refId ? '' : refId === userId ? "ℹ️ <i>Bu sizning o'z havolangiz. Uni do'stlaringizga yuboring.</i>"
    : participant.invited_by === refId ? `🤝 Sizni <b>${esc(inviter?.first_name)}</b> taklif qildi.`
      : inviter ? `ℹ️ <i>Sizni avvalroq</i> <b>${esc(inviter.first_name)}</b> <i>taklif qilgan, ball unga yoziladi.</i>`
        : "ℹ️ <i>Siz bu konkursda allaqachon qatnashyapsiz, shuning uchun bu taklif hisoblanmadi.</i>";

  if (!participant.verified) {
    // Telegram bitta xabarda 100 tagacha tugma ko'rsatadi, qolganlari keyingi tekshiruvda chiqadi.
    const shown = (missing.length ? missing : unknown).slice(0, 90);
    const rows = shown.filter((c) => c.url).map((c) => [{ text: `📢 ${c.title}`, url: c.url }]);
    rows.push([{ text: '✅ Tekshirish', callback_data: 'check' }]);
    const text = missing.length
      ? [
        `🎁 <b>${esc(contest.title)}</b>`,
        `🏆 <b>Sovrinlar</b>\n${quote(prizeLines(contest.prizes))}`,
        "📢 <b>Qatnashish uchun</b>\n1. Quyidagi kanallarga obuna bo'ling\n2. <b>Tekshirish</b> tugmasini bosing",
      ].join('\n\n')
      : "⚠️ <b>Obunani hozir tekshirib bo'lmadi</b>\n\n<i>Bir daqiqadan keyin qayta urinib ko'ring.</i>";
    return { view: message([refNote, text].filter(Boolean).join('\n\n'), rows), pending: true };
  }

  const [link, rank] = [await refLink(userId), await getRank(participant)];
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(contest.title)}`;
  const waiting = await countPending(contest.id, userId);
  const text = [
    refNote,
    `🎁 <b>${esc(contest.title)}</b>`,
    `🏆 <b>Sovrinlar</b>\n${quote(prizeLines(contest.prizes))}`,
    `📊 <b>Natijangiz</b>\nTaklif qilgan do'stlaringiz: <b>${participant.score}</b>\nO'rningiz: <b>${rank ?? "hali yo'q"}</b>`
      + (waiting ? `\n<i>Obunani tugatmagan do'stlar: ${waiting}</i>` : ''),
    `🔗 <b>Taklif havolangiz</b>\n<code>${esc(link)}</code>\n<i>Nusxalash uchun ustiga bosing</i>`,
    `⏳ Tugaydi: <b>${formatTime(contest.ends_at)}</b>`,
    "<i>Do'stingiz kanaldan chiqib ketsa, ball olib tashlanadi. Qaytsa, tiklanadi.</i>",
  ].filter(Boolean).join('\n\n');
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
  const list = top.map((u, i) => {
    const name = u.user_id === userId ? `<u>${esc(u.first_name)}</u> (siz)` : esc(u.first_name);
    return `${place(i + 1)} ${name}: <b>${u.score}</b>`;
  }).join('\n');
  return message(
    [
      `🏆 <b>TOP 10</b>\n<i>${esc(contest.title)}</i>`,
      list ? quote(list) : "<i>Hali hech kim do'st taklif qilmadi. Birinchi bo'ling!</i>",
      `📊 O'rningiz: <b>${rank ?? "hali yo'q"}</b>\nTaklif qilgan do'stlaringiz: <b>${joined.score}</b>`,
    ].join('\n\n'),
    [[{ text: '🔄 Yangilash', callback_data: 'top' }, { text: '⬅️ Orqaga', callback_data: 'home' }]],
  );
}
