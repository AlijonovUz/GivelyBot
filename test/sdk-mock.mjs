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
export const tg = { pins: [], members: new Map(), sent: [], fail: null, chats: new Map(), photos: new Map() };
export const setMember = (chatId, userId, status) => tg.members.set(`${chatId}:${userId}`, status);
const methods = {
  savePreparedInlineMessage: ({ user_id, result }) => {
    checkHtml(result.caption);
    if (result.caption.replace(/<[^>]*>/g, '').replace(/&\w+;/g, '.').length > 1024) throw new BotApiError(400, 'caption is too long');
    tg.sent.push({ method: 'savePreparedInlineMessage', user_id, result });
    return { id: 'p1', expiration_date: 0 };
  },
  forwardMessage: ({ chat_id, from_chat_id, message_id }) => {
    const m = tg.sent.find((x) => x.chat_id === from_chat_id && x.message_id === message_id);
    if (!m) throw new BotApiError(400, 'Bad Request: message to forward not found');
    return { message_id: 9000, chat: { id: chat_id }, text: m.text.replace(/<[^>]*>/g, ''), forward_origin: { type: 'channel', date: m.date } };
  },
  deleteMessage: () => true,
  pinChatMessage: (p) => { tg.pins.push(p.message_id); return true; },
  unpinChatMessage: (p) => { tg.pins.splice(tg.pins.indexOf(p.message_id), 1); return true; },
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
  getFileContent: (id) => id === 'chat' ? Uint8Array.from([1, 2, 3]) : tg.photos.get(Number(id.slice(1))),
};
// Telegram kabi: teglari noto'g'ri yoki juda uzun xabarni qabul qilmaydi.
const TAGS = new Set(['b', 'i', 'u', 's', 'a', 'code', 'pre', 'blockquote', 'tg-spoiler']);
export function checkHtml(html) {
  const open = [];
  for (const [, close, name] of html.matchAll(/<(\/?)([^\s>]*)[^>]*>/g)) {
    if (!TAGS.has(name)) throw new BotApiError(400, `Bad Request: unsupported tag ${name}`);
    if (!close) open.push(name);
    else if (open.pop() !== name) throw new BotApiError(400, `Bad Request: unmatched end tag ${name}`);
  }
  if (open.length) throw new BotApiError(400, `Bad Request: unclosed ${open}`);
  const plain = html.replace(/<[^>]*>/g, '');
  if (/[<>]|&(?!lt;|gt;|amp;|quot;)/.test(plain)) throw new BotApiError(400, `Bad Request: unescaped text ${plain}`);
  if (plain.replace(/&\w+;/g, '.').length > 4096) throw new BotApiError(400, 'Bad Request: message is too long');
}

export const api = new Proxy({}, {
  get: (_, method) => async (params = {}) => {
    const err = tg.fail?.(method, params);
    if (err) throw err;
    if (methods[method]) return methods[method](params);
    if (params.parse_mode === 'HTML') checkHtml(params.text);
    else if (/<\/?\w+>/.test(params.text ?? '')) throw new BotApiError(400, `parse_mode yo'q: ${params.text}`);
    const message_id = params.message_id ?? tg.sent.length + 1;
    tg.sent.push({ method, ...params, message_id, date: Math.floor(Date.now() / 1000) });
    return { message_id };
  },
});

// ---- cache, tasks, EndpointError ----
export const store = new Map();
export const cache = {
  async get(k) { return store.get(k) ?? null; },
  async set(k, v) { store.set(k, v); return true; },
  async add(k, v) { if (store.has(k)) return false; store.set(k, v); return true; },
};
const persistent = new Map();
export const kv = {
  async get(k) { return persistent.get(k) ?? null; },
  async set(k, v) { persistent.set(k, structuredClone(v)); return true; },
  clear: () => persistent.clear(),
};
export const queue = [];
export const tasks = { async enqueue(name, input = {}, opts = {}) { queue.push({ name, input, opts }); } };
export class EndpointError extends Error {}
