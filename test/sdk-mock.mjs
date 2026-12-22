// tgcloud SDK'ning faqat testlar uchun lokal nusxasi: haqiqiy SQLite, soxta Bot API.
import { DatabaseSync } from 'node:sqlite';

export const sqlite = new DatabaseSync(':memory:');

// ---- schema DSL -> CREATE TABLE ----
const col = (type) => (name) => {
  const c = { name, type, parts: [] };
  const add = (s) => { c.parts.push(s); return c; };
  c.primaryKey = (o) => add(`PRIMARY KEY${o?.autoIncrement ? ' AUTOINCREMENT' : ''}`);
  c.notNull = () => add('NOT NULL');
  c.unique = () => add('UNIQUE');
  c.default = (v) => add(`DEFAULT ${typeof v === 'string' ? `'${v}'` : v}`);
  return c;
};
export const integer = col('INTEGER');
export const text = col('TEXT');
export const primaryKey = ({ columns }) => ({ pk: columns.map((c) => c.name) });
export const index = (name) => ({ on: (...cols) => ({ index: name, cols: cols.map((c) => c.name) }) });
export function table(name, cols, extra) {
  const ex = Object.values(extra?.(cols) ?? {});
  const defs = Object.values(cols).map((c) => `${c.name} ${c.type} ${c.parts.join(' ')}`);
  for (const e of ex) if (e.pk) defs.push(`PRIMARY KEY (${e.pk.join(', ')})`);
  sqlite.exec(`CREATE TABLE ${name} (${defs.join(', ')})`);
  for (const e of ex) if (e.index) sqlite.exec(`CREATE INDEX ${e.index} ON ${name} (${e.cols.join(', ')})`);
  return { name };
}

const plain = (r) => (r ? { ...r } : null);
export const db = {
  async run(q, p = {}) {
    const r = sqlite.prepare(q).run(p);
    return { rowsAffected: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid), rows: [] };
  },
  async all(q, p = {}) { return sqlite.prepare(q).all(p).map(plain); },
  async get(q, p = {}) { return plain(sqlite.prepare(q).get(p)); },
};

// ---- Bot API ----
export class BotApiError extends Error {
  constructor(code, description, parameters) { super(description); Object.assign(this, { code, description, parameters }); }
}
export const tg = { members: new Map(), sent: [], fail: null, chats: new Map(), photos: new Map() };
export const setMember = (chatId, userId, status) => tg.members.set(`${chatId}:${userId}`, status);
const methods = {
  getMe: () => ({ id: 999, username: 'konkurs_test_bot' }),
  getChat: ({ chat_id }) => {
    const c = [...tg.chats.values()].find((x) => x.id === chat_id || `@${x.username}` === chat_id);
    if (!c) throw new BotApiError(400, 'Bad Request: chat not found');
    return c;
  },
  getChatMember: ({ chat_id, user_id }) => {
    if (user_id === 999) return tg.chats.get(chat_id).bot;
    return { status: tg.members.get(`${chat_id}:${user_id}`) ?? 'left' };
  },
  getUserProfilePhotos: ({ user_id }) => {
    const n = tg.photos.has(user_id) ? 1 : 0;
    return { total_count: n, photos: n ? [[{ file_id: `f${user_id}` }, { file_id: 'katta' }]] : [] };
  },
  getFileContent: (id) => tg.photos.get(Number(id.slice(1))),
  createChatInviteLink: () => ({ invite_link: 'https://t.me/+private' }),
};
export const api = new Proxy({}, {
  get: (_, method) => async (params = {}) => {
    const err = tg.fail?.(method, params);
    if (err) throw err;
    if (methods[method]) return methods[method](params);
    tg.sent.push({ method, ...params });
    return { message_id: tg.sent.length };
  },
});

// ---- cache, tasks, EndpointError ----
export const store = new Map();
export const cache = {
  async get(k) { return store.get(k) ?? null; },
  async set(k, v) { store.set(k, v); return true; },
  async add(k, v) { if (store.has(k)) return false; store.set(k, v); return true; },
};
export const queue = [];
export const tasks = { async enqueue(name, input = {}, opts = {}) { queue.push({ name, input, opts }); } };
export class EndpointError extends Error {}
