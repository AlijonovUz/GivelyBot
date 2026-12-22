// Reklama: bitta matn, bot javoblari tagida va Mini App'da banner bo'lib ko'rinadi. Hech kimga alohida xabar bormaydi.
import { api, kv } from 'sdk';
import { esc } from './util.js';

const KEY = 'ad'; // { text, buttonText, buttonUrl, enabled }

export const getSavedAd = () => kv.get(KEY);
export const saveAd = (ad) => kv.set(KEY, ad);

// Ko'rsatiladigan reklama yoki null. Reklamadagi xato asosiy ishni to'xtatmaydi.
export async function getAd() {
  try {
    const ad = await kv.get(KEY);
    return ad?.enabled ? ad : null;
  } catch (e) {
    console.warn('reklama o\'qilmadi', e.type ?? e.message);
    return null;
  }
}

// "@kanal", "t.me/kanal", "https://sayt.uz" -> to'liq havola, noto'g'ri bo'lsa null
export function parseUrl(value) {
  const url = value.trim().replace(/^@(?=\w)/, 'https://t.me/').replace(/^t\.me\//, 'https://t.me/');
  return /^https?:\/\/[^\s/.]+\.[^\s]+$/.test(url) ? url : null;
}

export function addAd(view, ad) {
  const rows = view.reply_markup?.inline_keyboard ?? [];
  return {
    ...view,
    text: `${view.text}\n\n<b>Reklama</b>\n${esc(ad.text)}`,
    reply_markup: { inline_keyboard: ad.buttonUrl ? [...rows, [{ text: ad.buttonText, url: ad.buttonUrl }]] : rows },
  };
}

// Xabarni reklama bilan yuboradi. Telegram reklamani qabul qilmasa, reklamasiz yuboradi.
export async function sendWithAd(view, send) {
  const ad = await getAd();
  if (!ad) return send(view);
  try {
    return await send(addAd(view, ad));
  } catch (e) {
    if (e.code !== 400 || /message is not modified/i.test(e.description ?? '')) throw e;
    console.warn('reklama bilan yuborilmadi', e.description);
    return send(view);
  }
}

// Saqlashdan oldin adminga namuna boradi: havola yaroqsiz bo'lsa, Telegram shu yerda rad etadi.
export function sendAdPreview(ad, adminId) {
  return api.sendMessage({
    chat_id: adminId,
    link_preview_options: { is_disabled: true },
    ...addAd({ text: "Namuna: reklama bot javoblarining tagida shunday ko'rinadi.", parse_mode: 'HTML' }, ad),
  });
}
