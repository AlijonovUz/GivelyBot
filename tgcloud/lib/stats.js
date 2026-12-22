// Kanal va reklama statistikasi. Bu yerdagi xato konkursni to'xtatmaydi, faqat logga yoziladi.
import { db } from 'sdk';
import { isAdmin } from './config.js';
import { now } from './util.js';

export async function quiet(work, fallback = null) {
  try {
    return await work();
  } catch (e) {
    console.warn('statistika', e.description ?? e.message);
    return fallback;
  }
}

// Faqat butun sonlar: SQL ichiga boshqa narsa tushmaydi.
export const list = (ids) => ids.map(Number).filter(Number.isSafeInteger).join(', ') || 'NULL';

// ---------- Kanallar ----------

// Obuna tekshiruvidan keyin: kim qaysi kanalda yo'q edi va keyin qo'shildi.
// Avval hamma kanalda bo'lgan odam chiqib qaytsa, yangi obunachi hisoblanmaydi.
export const trackCheck = (contestId, participant, { chats, missing, unknown }) => quiet(async () => {
  const user = participant.user_id;
  const skip = new Set([...missing, ...unknown].map((c) => c.chat_id));
  const present = chats.filter((c) => !skip.has(c.chat_id)).map((c) => c.chat_id);
  if (missing.length && participant.verified_at == null) {
    const values = missing.map((c) => `(:c, ${Number(c.chat_id)}, :u)`).join(', ');
    await db.run(
      `INSERT INTO chat_joins (contest_id, chat_id, user_id) VALUES ${values}
       ON CONFLICT (chat_id, user_id, contest_id) DO NOTHING`,
      { ':c': contestId, ':u': user },
    );
  }
  if (missing.length) {
    await db.run(
      `UPDATE chat_joins SET left_at = :now WHERE contest_id = :c AND user_id = :u
         AND chat_id IN (${list(missing.map((c) => c.chat_id))}) AND joined_at IS NOT NULL AND left_at IS NULL`,
      { ':c': contestId, ':u': user, ':now': now() },
    );
  }
  if (present.length) {
    await db.run(
      `UPDATE chat_joins SET joined_at = COALESCE(joined_at, :now), left_at = NULL
       WHERE contest_id = :c AND user_id = :u AND chat_id IN (${list(present)})
         AND (joined_at IS NULL OR left_at IS NOT NULL)`,
      { ':c': contestId, ':u': user, ':now': now() },
    );
  }
});

// Kanalga kirdi yoki chiqdi. Konkurs tugagandan keyin ham ishlaydi: qancha odam qolgani ko'rinadi.
export const trackMember = (chatId, userId, member) => quiet(() => db.run(
  member
    ? `UPDATE chat_joins SET joined_at = COALESCE(joined_at, :now), left_at = NULL
       WHERE chat_id = :chat AND user_id = :u AND (joined_at IS NOT NULL
         OR contest_id IN (SELECT id FROM contests WHERE status = 'active' AND ends_at > :now))`
    : `UPDATE chat_joins SET left_at = :now
       WHERE chat_id = :chat AND user_id = :u AND joined_at IS NOT NULL AND left_at IS NULL`,
  { ':chat': chatId, ':u': userId, ':now': now() },
));

// Map: konkurs id -> [{ id, title, joined, left }]
export async function channelStats(contestIds) {
  const rows = await quiet(() => db.all(
    `SELECT j.contest_id, j.chat_id, c.title, count(j.joined_at) AS joined, count(j.left_at) AS gone
     FROM chat_joins j JOIN chats c ON c.chat_id = j.chat_id
     WHERE j.contest_id IN (${list(contestIds)})
     GROUP BY j.contest_id, j.chat_id, c.title HAVING count(j.joined_at) > 0 ORDER BY joined DESC, c.title`,
  ), []);
  const stats = new Map(contestIds.map((id) => [id, []]));
  for (const r of rows) stats.get(r.contest_id).push({ id: r.chat_id, title: r.title, joined: r.joined, left: r.gone });
  return stats;
}

// ---------- Reklama ----------

const COLUMNS = { app: 'app_at', bot: 'bot_at', click: 'clicked_at' };

// Adminning o'zi hisobga kirmaydi.
export const trackAd = (adId, userId, kind) => (isAdmin(userId) ? null : quiet(() => db.run(
  `INSERT INTO ad_views (ad_id, user_id, ${COLUMNS[kind]}) VALUES (:ad, :u, :now)
   ON CONFLICT (ad_id, user_id) DO UPDATE SET ${COLUMNS[kind]} = COALESCE(${COLUMNS[kind]}, :now)`,
  { ':ad': adId, ':u': userId, ':now': now() },
)));

export const adStats = (adId) => quiet(() => db.get(
  'SELECT count(*) AS people, count(app_at) AS app, count(bot_at) AS bot, count(clicked_at) AS clicks FROM ad_views WHERE ad_id = :ad',
  { ':ad': adId },
));

export const wipeStats = () => quiet(async () => {
  await db.run('DELETE FROM chat_joins');
  await db.run('DELETE FROM ad_views');
});
