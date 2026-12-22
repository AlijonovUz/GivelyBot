// O'zgartirsangiz, `npx tgcloud push` qiling.

// Adminlarning Telegram ID'lari. O'z ID'ingizni bilish uchun botga /id yozing.
export const ADMIN_IDS = [6150504681];

// `npx tgcloud push` chiqargan manzil, masalan 'https://app123456.tgcloud.ai/'.
// Bo'sh bo'lsa, bot Mini App tugmalarisiz ishlayveradi.
export const MINI_APP_URL = 'https://app9007372985.tgcloud.ai/';

export const MAX_WINNERS = 20;

export function isAdmin(userId) {
  return ADMIN_IDS.includes(userId);
}
