// Database bilan ishlaydigan hamma so'rovlar shu yerda.
import { db } from 'sdk';
import { now } from './util.js';

// ---------- Foydalanuvchilar ----------

export async function saveUser(user) {
  await db.run(
    `INSERT INTO users (id, first_name, username, created_at)
     VALUES (:id, :name, :username, :now)
     ON CONFLICT (id) DO UPDATE SET first_name = :name, username = :username`,
    {
      ':id': user.id,
      ':name': (user.first_name || 'Foydalanuvchi').slice(0, 64),
      ':username': user.username ?? null,
      ':now': now(),
    },
  );
}

// ---------- Kanallar ----------

export async function saveChat(chat) {
  await db.run(
    `INSERT INTO chats (chat_id, title, username, url, bot_admin, can_post)
     VALUES (:id, :title, :username, :url, :admin, :post)
     ON CONFLICT (chat_id) DO UPDATE SET title = :title, username = :username,
       url = COALESCE(:url, url), bot_admin = :admin, can_post = :post`,
    {
      ':id': chat.chatId,
      ':title': chat.title,
      ':username': chat.username ?? null,
      ':url': chat.url ?? null,
      ':admin': chat.botAdmin ? 1 : 0,
      ':post': chat.canPost ? 1 : 0,
    },
  );
}

export function getChat(chatId) {
  return db.get('SELECT * FROM chats WHERE chat_id = :id', { ':id': chatId });
}

export function listChats() {
  return db.all('SELECT * FROM chats WHERE username IS NOT NULL ORDER BY required DESC, title');
}

export async function setChatRequired(chatId, required) {
  // required_at faqat 0 -> 1 o'tishda yangilanadi.
  await db.run(
    `UPDATE chats SET
       required_at = CASE WHEN :req = 1 AND required = 0 THEN :now ELSE required_at END,
       required = :req
     WHERE chat_id = :id`,
    { ':id': chatId, ':req': required ? 1 : 0, ':now': now() },
  );
}

export async function deleteChat(chatId) {
  await db.run('DELETE FROM chats WHERE chat_id = :id', { ':id': chatId });
}

// Ishtirokchi qo'shilgan paytda majburiy bo'lgan va hozir ham majburiy kanallar.
export function requiredChats(joinedAt) {
  return db.all(
    'SELECT * FROM chats WHERE required = 1 AND required_at <= :joined ORDER BY required_at, chat_id',
    { ':joined': joinedAt },
  );
}

// ---------- Konkurslar ----------

function readContest(row) {
  if (!row) return null;
  const prizes = JSON.parse(row.prizes);
  const minimums = row.minimums ? JSON.parse(row.minimums) : [];
  return {
    ...row,
    prizes,
    minimums: prizes.map((_, i) => minimums[i] ?? 0),
    winners: row.winners ? JSON.parse(row.winners) : null,
  };
}

export async function getContest(id) {
  return readContest(await db.get('SELECT * FROM contests WHERE id = :id', { ':id': id }));
}

// Ball yig'ish mumkin bo'lgan konkurs.
export async function getActiveContest() {
  return readContest(await db.get(
    `SELECT * FROM contests WHERE status = 'active' AND ends_at > :now LIMIT 1`,
    { ':now': now() },
  ));
}

// Hali tugamagan konkurs: rejalashtirilgan, faol yoki yakunlanayotgan.
export async function getOpenContest() {
  return readContest(await db.get(
    `SELECT * FROM contests WHERE status IN ('scheduled', 'active', 'finishing')
     ORDER BY id DESC LIMIT 1`,
  ));
}

export async function getLastFinished() {
  return readContest(await db.get(
    `SELECT * FROM contests WHERE status = 'finished' ORDER BY ends_at DESC, id DESC LIMIT 1`,
  ));
}

export async function listFinished(limit = 20) {
  const rows = await db.all(
    `SELECT * FROM contests WHERE status = 'finished' ORDER BY ends_at DESC, id DESC LIMIT :n`,
    { ':n': limit },
  );
  return rows.map(readContest);
}

const contestParams = (c) => ({
  ':title': c.title,
  ':descr': c.description,
  ':ends': c.endsAt,
  ':count': c.winnersCount,
  ':prizes': JSON.stringify(c.prizes),
  ':minimums': JSON.stringify(c.minimums),
  ':chat': c.announceChatId,
});

// Ochiq konkurs bo'lsa hech narsa qo'shilmaydi, false qaytadi.
export async function createContest(c) {
  const res = await db.run(
    `INSERT INTO contests
       (title, description, starts_at, ends_at, winners_count, prizes, minimums, announce_chat_id, status, created_at)
     SELECT :title, :descr, :starts, :ends, :count, :prizes, :minimums, :chat, 'scheduled', :now
     WHERE NOT EXISTS (
       SELECT 1 FROM contests WHERE status IN ('scheduled', 'active', 'finishing'))`,
    { ...contestParams(c), ':starts': c.startsAt, ':now': now() },
  );
  return res.rowsAffected === 1;
}

// Boshlanish vaqtini faqat hali boshlanmagan konkursda o'zgartirish mumkin.
export async function updateContest(id, c) {
  const res = await db.run(
    `UPDATE contests SET title = :title, description = :descr, ends_at = :ends,
       winners_count = :count, prizes = :prizes, minimums = :minimums, announce_chat_id = :chat,
       starts_at = CASE WHEN status = 'scheduled' THEN :starts ELSE starts_at END
     WHERE id = :id AND status IN ('scheduled', 'active')`,
    { ...contestParams(c), ':starts': c.startsAt, ':id': id },
  );
  return res.rowsAffected === 1;
}

// Holatni atomik almashtiradi. Faqat bitta chaqiruv true oladi.
export async function moveContest(id, from, to) {
  const res = await db.run(
    'UPDATE contests SET status = :to WHERE id = :id AND status = :from',
    { ':id': id, ':from': from, ':to': to },
  );
  return res.rowsAffected === 1;
}

// Hamma konkurs, ishtirokchi va foydalanuvchilarni o'chiradi. Qaytarib bo'lmaydi.
// Avval konkurslar: shu payt kelgan so'rov yangi ball yoza olmaydi.
export async function wipe(withChats) {
  await db.run('DELETE FROM contests');
  await db.run('DELETE FROM participants');
  await db.run('DELETE FROM users');
  if (withChats) await db.run('DELETE FROM chats');
}

// ---------- Ishtirokchilar ----------

export function getParticipant(contestId, userId) {
  return db.get(
    'SELECT * FROM participants WHERE contest_id = :c AND user_id = :u',
    { ':c': contestId, ':u': userId },
  );
}

// Taklifchi: botga ma'lum odam, o'zi emas va u ham shu odam taklifi bilan kelmagan.
const INVITER = `(SELECT r.id FROM users r WHERE r.id = :ref AND r.id <> :u
  AND NOT EXISTS (SELECT 1 FROM participants p
    WHERE p.contest_id = :c AND p.user_id = :ref AND p.invited_by = :u))`;

// Ishtirokchini konkursga qo'shadi. Birinchi taklifchi o'zgarmaydi. Botni avval havolasiz ochgan odam
// obunasini hali tasdiqlatmagan bo'lsa, keyin ochgan havolasi hisobga olinadi.
export async function joinContest(contestId, userId, refId) {
  await db.run(
    `INSERT INTO participants (contest_id, user_id, invited_by, joined_at)
     VALUES (:c, :u, ${INVITER}, :now)
     ON CONFLICT (contest_id, user_id) DO NOTHING`,
    { ':c': contestId, ':u': userId, ':ref': refId ?? null, ':now': now() },
  );
  if (refId) {
    await db.run(
      `UPDATE participants SET invited_by = ${INVITER}
       WHERE contest_id = :c AND user_id = :u AND invited_by IS NULL AND verified_at IS NULL`,
      { ':c': contestId, ':u': userId, ':ref': refId },
    );
  }
  // Do'stlari undan oldin kirgan bo'lishi mumkin (eski havola orqali).
  await recountScore(contestId, userId);
  return getParticipant(contestId, userId);
}

// Obuna holatini yozadi va o'zgargan bo'lsa taklifchining ballini qayta sanaydi.
// `status` - yozuvga ruxsat berilgan konkurs holati.
export async function setVerified(contestId, participant, verified, status = 'active') {
  const res = await db.run(
    `UPDATE participants SET verified = :v, checked_at = :now,
       verified_at = CASE WHEN :v = 1 THEN COALESCE(verified_at, :now) ELSE verified_at END
     WHERE contest_id = :c AND user_id = :u AND verified <> :v
       AND EXISTS (SELECT 1 FROM contests k WHERE k.id = :c AND k.status = :status
         AND (k.status <> 'active' OR k.ends_at > :now))`,
    {
      ':c': contestId, ':u': participant.user_id, ':v': verified ? 1 : 0,
      ':now': now(), ':status': status,
    },
  );
  if (res.rowsAffected === 0) {
    await db.run(
      'UPDATE participants SET checked_at = :now WHERE contest_id = :c AND user_id = :u',
      { ':c': contestId, ':u': participant.user_id, ':now': now() },
    );
    return false;
  }
  if (participant.invited_by) await recountScore(contestId, participant.invited_by);
  return true;
}

export async function setBanned(contestId, userId, banned) {
  await db.run(
    'UPDATE participants SET banned = :b WHERE contest_id = :c AND user_id = :u',
    { ':c': contestId, ':u': userId, ':b': banned ? 1 : 0 },
  );
  const p = await getParticipant(contestId, userId);
  if (p?.invited_by) await recountScore(contestId, p.invited_by);
  return p;
}

// Ball +1/-1 qilinmaydi, har doim noldan sanaladi: xato to'planib qolmaydi.
// score_at = oxirgi hisoblangan do'st tasdiqlangan vaqt, ya'ni shu ballga yetgan vaqt.
const RECOUNT = `UPDATE participants SET
  score = (SELECT count(*) FROM participants f WHERE f.contest_id = participants.contest_id
    AND f.invited_by = participants.user_id AND f.verified = 1 AND f.banned = 0),
  score_at = COALESCE((SELECT max(f.verified_at) FROM participants f
    WHERE f.contest_id = participants.contest_id
    AND f.invited_by = participants.user_id AND f.verified = 1 AND f.banned = 0), 0)
  WHERE contest_id = :c`;

export async function recountScore(contestId, userId) {
  await db.run(`${RECOUNT} AND user_id = :u`, { ':c': contestId, ':u': userId });
}

export async function recountAll(contestId) {
  await db.run(RECOUNT, { ':c': contestId });
}

// ---------- Reyting ----------

const RANKED = 'contest_id = :c AND verified = 1 AND banned = 0 AND score > 0';

// key: Mini App'da Telegram ID o'rniga ishlatiladigan ichki raqam.
export function getTop(contestId, limit = 10) {
  return db.all(
    `SELECT p.key, p.user_id, p.score, u.first_name, u.username
     FROM (SELECT rowid AS key, user_id, score, score_at FROM participants WHERE ${RANKED}
       ORDER BY score DESC, score_at, user_id LIMIT :n) p
     JOIN users u ON u.id = p.user_id
     ORDER BY p.score DESC, p.score_at, p.user_id`,
    { ':c': contestId, ':n': limit },
  );
}

// O'rin, reytingda bo'lmasa null.
export async function getRank(p) {
  if (!p || !p.verified || p.banned || p.score === 0) return null;
  const row = await db.get(
    `SELECT count(*) AS n FROM participants WHERE ${RANKED} AND (score > :s OR (score = :s
       AND (score_at < :at OR (score_at = :at AND user_id < :u))))`,
    { ':c': p.contest_id, ':s': p.score, ':at': p.score_at, ':u': p.user_id },
  );
  return row.n + 1;
}

export async function countParticipants(contestId) {
  const row = await db.get(
    'SELECT count(*) AS n FROM participants WHERE contest_id = :c AND verified = 1',
    { ':c': contestId },
  );
  return row.n;
}

// Havola orqali kirgan, lekin hali hamma kanalga obuna bo'lmagan do'stlar.
export async function countPending(contestId, userId) {
  const row = await db.get(
    'SELECT count(*) AS n FROM participants WHERE contest_id = :c AND invited_by = :u AND verified = 0 AND banned = 0',
    { ':c': contestId, ':u': userId },
  );
  return row.n;
}

export function getUser(id) {
  return db.get('SELECT * FROM users WHERE id = :id', { ':id': id });
}

// Admin ro'yxati: bo'sh qidiruvda ball bo'yicha, aks holda ID, username yoki ism bo'yicha.
export function searchParticipants(contestId, query) {
  const q = query.replace(/^@/, '').replace(/[\\%_]/g, '\\$&');
  return db.all(
    `SELECT p.user_id, p.score, p.verified, p.banned, u.first_name, u.username,
       (SELECT i.first_name FROM users i WHERE i.id = p.invited_by) AS inviter,
       (SELECT count(*) FROM participants f
         WHERE f.contest_id = p.contest_id AND f.invited_by = p.user_id) AS invited
     FROM participants p JOIN users u ON u.id = p.user_id
     WHERE p.contest_id = :c AND (:q = '' OR CAST(p.user_id AS TEXT) = :q
       OR u.username LIKE '%' || :q || '%' ESCAPE '\\'
       OR u.first_name LIKE '%' || :q || '%' ESCAPE '\\')
     ORDER BY p.score DESC, p.score_at, p.user_id LIMIT CASE WHEN :q = '' THEN 10 ELSE 50 END`,
    { ':c': contestId, ':q': q },
  );
}

// Admin uchun: shu odam taklif qilganlar, yangilari yuqorida.
export function listFriends(contestId, userId, limit = 100) {
  return db.all(
    `SELECT p.user_id, p.verified, p.banned, p.joined_at, u.first_name, u.username
     FROM participants p JOIN users u ON u.id = p.user_id
     WHERE p.contest_id = :c AND p.invited_by = :u ORDER BY p.joined_at DESC, p.user_id DESC LIMIT :n`,
    { ':c': contestId, ':u': userId, ':n': limit },
  );
}

// Yakuniy tekshiruv: TOP N va ularning do'stlaridan hali qayta tekshirilmaganlar.
export function nextToRecheck(contest, limit) {
  return db.all(
    `WITH top AS (SELECT user_id FROM participants WHERE ${RANKED}
       ORDER BY score DESC, score_at, user_id LIMIT :n)
     SELECT * FROM participants
     WHERE contest_id = :c AND verified = 1 AND banned = 0 AND checked_at < :ends
       AND (user_id IN (SELECT user_id FROM top) OR invited_by IN (SELECT user_id FROM top))
     LIMIT :limit`,
    { ':c': contest.id, ':n': contest.winners_count, ':ends': contest.ends_at, ':limit': limit },
  );
}
