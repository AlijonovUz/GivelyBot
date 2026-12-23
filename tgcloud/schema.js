import { table, integer, text, index, primaryKey } from 'sdk/db';

// Vaqtlar hamma joyda unix soniyada (UTC) saqlanadi.

export const users = table('users', {
  id: integer('id').primaryKey(), // Telegram user id
  firstName: text('first_name').notNull(),
  username: text('username'),
  createdAt: integer('created_at').notNull(),
});

// Bot admin bo'lgan kanal va guruhlar. required = 1 bo'lsa, obuna majburiy.
export const chats = table('chats', {
  chatId: integer('chat_id').primaryKey(),
  title: text('title').notNull(),
  username: text('username'),
  url: text('url'),
  botAdmin: integer('bot_admin').notNull().default(0),
  canPost: integer('can_post').notNull().default(0),
  required: integer('required').notNull().default(0),
  requiredAt: integer('required_at'),
});

export const contests = table('contests', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  startsAt: integer('starts_at').notNull(),
  endsAt: integer('ends_at').notNull(),
  winnersCount: integer('winners_count').notNull(),
  prizes: text('prizes').notNull(), // JSON: ["1-o'rin mukofoti", ...]
  minimums: text('minimums'), // JSON: har bir o'rin uchun eng kam do'st soni, 0 = shart yo'q
  winners: text('winners'), // JSON, yakunda yoziladi
  announceChatId: integer('announce_chat_id').notNull(),
  // scheduled | active | finishing | finished | cancelled
  status: text('status').notNull().default('scheduled'),
  // 0 = kutilmoqda, 1 = yuborildi, 2 = yuborib bo'lmadi
  startAnnounced: integer('start_announced').notNull().default(0),
  startAttempts: integer('start_attempts').notNull().default(0),
  endAnnounced: integer('end_announced').notNull().default(0),
  endAttempts: integer('end_attempts').notNull().default(0),
  finalizeAt: integer('finalize_at').notNull().default(0),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  statusIdx: index('idx_contests_status').on(t.status),
}));

export const participants = table('participants', {
  contestId: integer('contest_id').notNull(),
  userId: integer('user_id').notNull(),
  invitedBy: integer('invited_by'),
  joinedAt: integer('joined_at').notNull(),
  verified: integer('verified').notNull().default(0), // hozir hamma kanalga obunami
  verifiedAt: integer('verified_at'), // birinchi marta tasdiqlangan vaqt, o'zgarmaydi
  checkedAt: integer('checked_at').notNull().default(0),
  banned: integer('banned').notNull().default(0),
  score: integer('score').notNull().default(0),
  scoreAt: integer('score_at').notNull().default(0),
}, (t) => ({
  pk: primaryKey({ columns: [t.contestId, t.userId] }),
  invitedIdx: index('idx_participants_invited').on(t.contestId, t.invitedBy),
  rankIdx: index('idx_participants_rank').on(t.contestId, t.score),
}));

// Kanal statistikasi: konkursga kirganda kanalda yo'q edi. joined_at = keyin obuna bo'ldi, left_at = chiqib ketdi.
export const chatJoins = table('chat_joins', {
  contestId: integer('contest_id').notNull(),
  chatId: integer('chat_id').notNull(),
  userId: integer('user_id').notNull(),
  joinedAt: integer('joined_at'),
  leftAt: integer('left_at'),
}, (t) => ({
  pk: primaryKey({ columns: [t.chatId, t.userId, t.contestId] }),
  contestIdx: index('idx_chat_joins_contest').on(t.contestId, t.chatId),
}));

// Reklama statistikasi: bir odam bir reklamada bitta qator.
export const adViews = table('ad_views', {
  adId: integer('ad_id').notNull(),
  userId: integer('user_id').notNull(),
  appAt: integer('app_at'),
  botAt: integer('bot_at'),
  clickedAt: integer('clicked_at'),
}, (t) => ({
  pk: primaryKey({ columns: [t.adId, t.userId] }),
}));
