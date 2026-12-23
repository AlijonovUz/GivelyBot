// Bot chatidagi xabarlar. Mini App ulanmagan bo'lsa ham konkurs to'liq ishlaydi.
import { MINI_APP_URL } from './config.js';
import { esc, formatTime, typo } from './util.js';
import { advanceQuietly } from './lifecycle.js';
import { place, prizeLines } from './announce.js';
import { awards, toPrize } from './prizes.js';
import { refLink, refreshParticipant } from './telegram.js';
import { countPending, getActiveContest, getLastFinished, getOpenContest, getRank, getTop, getUser, joinContest } from './store.js';

const appRow = () => (MINI_APP_URL
  ? [[{ text: 'Ilovani ochish', web_app: { url: MINI_APP_URL } }]]
  : []);

function message(text, rows = []) {
  return {
    text: typo(text),
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [...rows, ...appRow()] },
  };
}

async function noContestView() {
  const open = await getOpenContest();
  if (open?.status === 'scheduled') {
    return message([
      `🎁 <b>${esc(open.title)}</b>\nTez orada boshlanadi.`,
      `<b>Sovrinlar</b>\n${prizeLines(open.prizes, open.minimums)}`,
      `Boshlanishi: <b>${formatTime(open.starts_at)}</b>`,
      'Boshlanganda /start buyrug\'ini qayta yuboring.',
    ].join('\n\n'));
  }
  if (open) return message("<b>Konkurs tugadi</b>\n\nObunalar qayta tekshirilyapti, g'oliblar tez orada e'lon qilinadi.");
  const last = await getLastFinished();
  if (last?.winners?.length) {
    const list = last.winners.map((w) => `${place(w.place)} <b>${esc(w.name)}</b>, ${w.score} ta do'st`).join('\n');
    return message([
      "<b>Hozir faol konkurs yo'q</b>",
      `<b>${esc(last.title)}</b> ${last.winners.length === 1 ? "g'olibi" : "g'oliblari"}\n${list}`,
      "Yangi konkurs boshlanganda kanalda e'lon qilamiz.",
    ].join('\n\n'));
  }
  return message("<b>Hozir faol konkurs yo'q</b>\n\nYangisi boshlanganda kanalda e'lon qilamiz.");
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
  const refNote = !refId ? '' : refId === userId ? "Bu sizning o'z havolangiz. Uni do'stlaringizga yuboring."
    : participant.invited_by === refId ? `Sizni <b>${esc(inviter?.first_name)}</b> taklif qildi.`
      : inviter ? `Sizni avvalroq <b>${esc(inviter.first_name)}</b> taklif qilgan, ball unga yoziladi.`
        : "Siz bu konkursda allaqachon qatnashyapsiz, shuning uchun bu taklif hisoblanmadi.";

  if (!participant.verified) {
    // Telegram bitta xabarda 100 tagacha tugma ko'rsatadi, qolganlari keyingi tekshiruvda chiqadi.
    const shown = (missing.length ? missing : unknown).slice(0, 90);
    const rows = shown.filter((c) => c.url).map((c) => [{ text: `${c.title}`, url: c.url }]);
    rows.push([{ text: 'Tekshirish', callback_data: 'check' }]);
    const text = missing.length
      ? [
        `🎁 <b>${esc(contest.title)}</b>`,
        `<b>Sovrinlar</b>\n${prizeLines(contest.prizes, contest.minimums)}`,
        "<b>Qatnashish uchun</b>\n1. Quyidagi kanallarga obuna bo'ling.\n2. “<b>Tekshirish</b>” tugmasini bosing.",
      ].join('\n\n')
      : "<b>Obunani hozir tekshirib bo'lmadi</b>\n\nBir daqiqadan keyin qayta urinib ko'ring.";
    return { view: message([refNote, text].filter(Boolean).join('\n\n'), rows), pending: true };
  }

  const [link, rank] = [await refLink(userId), await getRank(participant)];
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`${contest.title}${contest.prizes[0] ? `, sovrin: ${contest.prizes[0]}` : ''}`)}`;
  const waiting = await countPending(contest.id, userId);
  const top = await getTop(contest.id, contest.winners_count);
  const prize = awards(top, contest).get(userId);
  const need = !prize && !participant.banned && toPrize(top, contest, userId, participant.score);
  // Shart bor konkursda o'rin faqat shartini bajargan odamga beriladi, ilovadagi kabi.
  const rules = contest.minimums.some(Boolean);
  const text = [
    refNote,
    `🎁 <b>${esc(contest.title)}</b>`,
    `<b>Sovrinlar</b>\n${prizeLines(contest.prizes, contest.minimums)}`,
    `<b>Natijangiz</b>\nTaklif qilgan do'stlaringiz: <b>${participant.score}</b>\nO'rningiz: <b>${(rules ? prize : rank) ?? "hali yo'q"}</b>`
      + (prize ? '\nHozir sovrin sizda.' : need ? `\n<b>${need.place}-o'ringacha</b> yana <b>${need.need}</b> ta do'st kerak.` : '')
      + (waiting ? `\nObunani tugatmagan do'stlar: ${waiting}` : ''),
    `<b>Taklif havolangiz</b>\n<code>${esc(link)}</code>`,
    `Tugaydi: <b>${formatTime(contest.ends_at)}</b>`,
    "Do'stingiz kanaldan chiqib ketsa, ball olib tashlanadi. Qaytsa, tiklanadi.",
  ].filter(Boolean).join('\n\n');
  return {
    pending: false,
    view: message(text, [
      [{ text: 'Havolani nusxalash', copy_text: { text: link } }],
      [{ text: 'Ulashish', url: share }, { text: 'TOP 10', callback_data: 'top' }],
    ]),
  };
}

export async function topView(userId) {
  const contest = await getActiveContest();
  if (!contest) return noContestView();
  const joined = await joinContest(contest.id, userId, null);
  const [top, rank] = [await getTop(contest.id, Math.max(10, contest.winners_count)), await getRank(joined)];
  const rules = contest.minimums.some(Boolean);
  const prizeOf = awards(top, contest);
  const line = (u, i) => {
    const name = u.user_id === userId ? `${esc(u.first_name)} (siz)` : esc(u.first_name);
    if (!rules) return `${place(i + 1)} ${name}: <b>${u.score}</b>`;
    if (prizeOf.has(u.user_id)) return `${place(prizeOf.get(u.user_id))} ${name}: <b>${u.score}</b>`;
    const next = toPrize(top, contest, u.user_id, u.score);
    return `${name}${next ? `: ${next.place}-o'ringacha ${next.need} ta do'st` : ''}`;
  };
  const list = top.slice(0, 10).map(line).join('\n');
  return message(
    [
      `<b>TOP 10</b>\n${esc(contest.title)}`,
      list || "Hali hech kim do'st taklif qilmadi. Birinchi bo'ling!",
      `O'rningiz: <b>${(rules ? prizeOf.get(userId) : rank) ?? "hali yo'q"}</b>\nTaklif qilgan do'stlaringiz: <b>${joined.score}</b>`,
    ].join('\n\n'),
    [[{ text: 'Yangilash', callback_data: 'top' }, { text: 'Orqaga', callback_data: 'home' }]],
  );
}
