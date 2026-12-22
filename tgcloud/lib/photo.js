// Profil rasmini Mini App ko'rsata oladigan data URL ko'rinishida beradi.
// Telegram'ning fayl havolasida bot tokeni bo'ladi, shuning uchun havola emas, rasmning o'zi yuboriladi.
import { api, cache } from 'sdk';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const MAX_BYTES = 45000; // base64'da cache'ning 64 KB limitiga sig'adi

export function toBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += CHARS[n >> 18] + CHARS[(n >> 12) & 63]
      + (i + 1 < bytes.length ? CHARS[(n >> 6) & 63] : '=')
      + (i + 2 < bytes.length ? CHARS[n & 63] : '=');
  }
  return out;
}

// Rasm yo'q yoki maxfiylik sozlamasi bilan yopilgan bo'lsa null.
export async function getPhoto(userId) {
  const key = `photo:${userId}`;
  const hit = await cache.get(key);
  if (hit !== null) return hit || null;
  try {
    const { photos } = await api.getUserProfilePhotos({ user_id: userId, limit: 1 });
    const smallest = photos[0]?.[0];
    const bytes = smallest ? await api.getFileContent(smallest.file_id) : null;
    const url = bytes && bytes.length <= MAX_BYTES ? `data:image/jpeg;base64,${toBase64(bytes)}` : '';
    await cache.set(key, url, { ttl: url ? 86400 : 3600 });
    return url || null;
  } catch (e) {
    console.warn('profil rasmi olinmadi', userId, e.description ?? e.message);
    return null;
  }
}
