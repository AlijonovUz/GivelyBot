import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkHtml, kv, sqlite, tg, setMember, store, queue, BotApiError } from './sdk-mock.mjs';
import '../tgcloud/schema.js';
import onMessage from '../tgcloud/handlers/message.js';
import onCallback from '../tgcloud/handlers/callback_query.js';
import onChatMember from '../tgcloud/handlers/chat_member.js';
import onMyChatMember from '../tgcloud/handlers/my_chat_member.js';
import state from '../tgcloud/endpoints/state.js';
import chatPhotos from '../tgcloud/endpoints/chatPhotos.js';
import photos from '../tgcloud/endpoints/photos.js';
import admin from '../tgcloud/endpoints/admin.js';
import { parseUrl } from '../tgcloud/lib/ads.js';
import adEvent from '../tgcloud/endpoints/adEvent.js';
import share from '../tgcloud/endpoints/share.js';
import tick from '../tgcloud/tasks/tick.js';
import finalize from '../tgcloud/tasks/finalize.js';
import { toBase64 } from '../tgcloud/lib/photo.js';
import { formatTime, parseLocalTime } from '../tgcloud/lib/util.js';

const CH = -1001;
const CH2 = -1002;
const REAL_NOW = Date.now;
let clock;
const T0 = parseLocalTime('2027-01-01T10:00');

const user = (id, extra = {}) => ({ id, first_name: `U${id}`, is_bot: false, ...extra });
const start = (id, payload = '') => onMessage({ chat: { id, type: 'private' }, from: user(id), text: `/start ${payload}`.trim() });
const press = (id, data) => onCallback({ id: 'q', from: user(id), data, message: { chat: { id }, message_id: 1 } });
const call = (id, action, extra = {}) => admin({ action, ...extra }, { initData: { user: user(id) } });
const app = (id, input = {}, start_param) => state(input, { initData: { user: user(id), start_param } });
const member = async (chat, id, status) => {
  setMember(chat, id, status);
  await onChatMember({ chat: { id: chat }, new_chat_member: { status, user: user(id) } });
};
const row = (id, c) => sqlite.prepare('SELECT * FROM participants WHERE user_id = ? AND contest_id = COALESCE(?, (SELECT max(id) FROM contests))').get(id, c ?? null);
const status = () => sqlite.prepare('SELECT status FROM contests ORDER BY id DESC LIMIT 1').get().status;
const posts = () => tg.sent.filter((m) => m.method === 'sendMessage' && m.chat_id === CH);

const form = (o = {}) => ({
  title: 'Yangi yil', description: '<b>x</b>', startsAt: '2027-01-01T10:00', endsAt: '2027-01-02T10:00',
  winnersCount: 3, prizes: ['iPhone', 'AirPods', 'Kitob'], announceChatId: CH, ...o,
});
async function drain() {
  for (let i = 0; i < 500; i++) {
    const at = queue.findIndex((q) => q.name === 'finalize');
    if (at < 0) return;
    await finalize(queue.splice(at, 1)[0].input);
  }
}
async function begin(o) { await call(1, 'saveContest', form(o)); await tick(); }
async function invite(inviter, id) {
  await start(id, `ref_${inviter}`);
  clock += 1;
  await member(CH, id, 'member');
}

beforeEach(async () => {
  for (const t of ['users', 'chats', 'contests', 'participants', 'chat_joins', 'ad_views']) sqlite.exec(`DELETE FROM ${t}`);
  tg.sent.length = 0; tg.members.clear(); tg.chats.clear(); tg.fail = null; store.clear(); kv.clear(); queue.length = 0;
  clock = T0;
  Date.now = () => clock * 1000;
  const bot = { status: 'administrator', can_post_messages: true, can_invite_users: true };
  tg.chats.set(CH, { id: CH, type: 'channel', title: 'Asosiy', username: 'asosiy', bot });
  tg.chats.set(CH2, { id: CH2, type: 'channel', title: 'Ikkinchi', username: 'ikkinchi', bot });
  await call(1, 'addChat', { chat: '@asosiy' });
  await call(1, 'setRequired', { chatId: CH, required: true });
});
// Botdan chiqqan har bir matn: tutuq belgilari to'g'ri, savol sarlavhasi so'roq belgisi bilan.
test.afterEach(() => {
  for (const { text = '', result } of tg.sent) {
    const all = `${text}${result?.caption ?? ''}`;
    assert.doesNotMatch(all, /'/, all);
    assert.doesNotMatch(all, /<b>Qanday[^?<]*<\/b>/, all);
  }
});
test.after(() => { Date.now = REAL_NOW; });

test('vaqt Toshkent bo\'yicha', () => {
  assert.equal(T0, Date.UTC(2027, 0, 1, 5) / 1000);
  assert.equal(formatTime(T0), '01.01.2027 10:00');
});

test('ball obunadan keyin yoziladi, chiqsa olinadi, qaytsa tiklanadi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member');
  await start(11, 'ref_10');
  assert.equal(row(10).score, 0);
  await member(CH, 11, 'member');
  assert.equal(row(10).score, 1);
  const at = row(10).score_at;
  await member(CH, 11, 'left');
  assert.equal(row(10).score, 0);
  clock += 100;
  await member(CH, 11, 'member');
  assert.equal(row(10).score, 1);
  assert.equal(row(10).score_at, at);
  assert.equal(tg.sent.filter((m) => m.chat_id === 10 && /qo‘shildi/.test(m.text)).length, 1);
});

test('o\'zini, bir-birini va ikki marta taklif qilish hisoblanmaydi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member');
  await start(20); await member(CH, 20, 'member');
  await start(10, 'ref_10');
  await start(20, 'ref_10');
  assert.equal(row(10).score, 0);
  await invite(10, 11);
  await start(11, 'ref_20');
  assert.equal(row(11).invited_by, 10);
  assert.equal(row(20).score, 0);
});

test('taklifchi hali qo\'shilmagan bo\'lsa ham halqa hosil bo\'lmaydi', async () => {
  await start(10); // bot biladi, konkursda yo'q
  await begin();
  await invite(10, 11);
  await start(10, 'ref_11'); await member(CH, 10, 'member');
  assert.equal(row(10).invited_by, null);
  assert.equal(row(10).score, 1);
  assert.equal(row(11).score, 0);
});

test('keyingi konkurs 0 dan boshlanadi, eski foydalanuvchi yana hisoblanadi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member');
  await invite(10, 11);
  clock = parseLocalTime('2027-01-02T10:00');
  await tick(); await drain();
  assert.equal(status(), 'finished');
  await begin({ startsAt: '2027-01-02T10:00', endsAt: '2027-01-03T10:00' });
  await start(10);
  assert.equal(row(10).score, 0);
  await start(11, 'ref_10');
  assert.equal(row(10).score, 1);
});

test('to\'liq sikl: e\'lonlar bir martadan, g\'oliblar va tenglik', async () => {
  await call(1, 'saveContest', form({ startsAt: '2027-01-01T11:00' }));
  await tick();
  assert.equal(status(), 'scheduled');
  assert.equal(posts().length, 0);
  clock += 3600;
  await tick(); await tick();
  assert.equal(posts().length, 1);
  assert.match(posts()[0].text, /&lt;b&gt;x/);
  for (const id of [10, 20, 30, 40]) { await start(id); await member(CH, id, 'member'); }
  await invite(20, 21); await invite(20, 22);
  await invite(10, 11); await invite(10, 12);
  await invite(30, 31);
  clock = parseLocalTime('2027-01-02T10:00');
  await tick(); await drain(); await tick();
  assert.equal(posts().length, 2);
  const [h] = (await call(1, 'overview')).history;
  assert.deepEqual(h.winners.map((w) => [w.userId, w.score, w.prize]), [[20, 2, 'iPhone'], [10, 2, 'AirPods'], [30, 1, 'Kitob']]);
});

test('yakuniy tekshiruv: chat_member kelmagan chiqishlar ham topiladi', async () => {
  await begin({ winnersCount: 1, prizes: ['iPhone'] });
  for (const id of [10, 20]) { await start(id); await member(CH, id, 'member'); }
  for (let i = 100; i < 150; i++) await invite(10, i);
  await invite(20, 200); await invite(20, 201);
  for (let i = 100; i < 149; i++) setMember(CH, i, 'left'); // update'siz chiqib ketdi
  clock = parseLocalTime('2027-01-02T10:00');
  await tick(); await drain();
  const [h] = (await call(1, 'overview')).history;
  assert.deepEqual(h.winners.map((w) => [w.userId, w.score]), [[20, 2]]);
});

test('yakunda flood limiti bo\'lsa kutib davom etadi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member'); await invite(10, 11);
  clock = parseLocalTime('2027-01-02T10:00');
  queue.length = 0;
  let n = 0;
  tg.fail = (m) => (m === 'getChatMember' && n++ === 0 ? new BotApiError(429, 'Too Many Requests', { retry_after: 7 }) : null);
  await tick();
  assert.equal(status(), 'finishing');
  assert.equal(queue[0].opts.delay, 8);
  await drain();
  assert.equal(status(), 'finished');
});

test('to\'xtab qolgan finalize qayta ishga tushadi', async () => {
  await begin({ winnersCount: 1, prizes: ['iPhone'] });
  await start(10); await member(CH, 10, 'member');
  for (let i = 100; i < 130; i++) await invite(10, i);
  clock = parseLocalTime('2027-01-02T10:00');
  await tick();
  assert.equal(status(), 'finishing');
  queue.length = 0; // task yo'qoldi
  await tick();
  assert.equal(status(), 'finishing', 'bir daqiqagacha kutadi');
  clock += 61;
  await tick();
  assert.equal(status(), 'finished');
});

test('cron umuman ishlamasa ham: ilova yoki bot ochilganda konkurs yuradi', async () => {
  await call(1, 'saveContest', form({ startsAt: '2027-01-01T11:00' }));
  assert.equal((await app(10)).contest.status, 'scheduled');
  clock += 3600;
  assert.equal((await app(10)).contest.status, 'active');
  assert.equal(posts().length, 1);
  await app(10); await start(11);
  assert.equal(posts().length, 1);
  clock = parseLocalTime('2027-01-02T10:00');
  await start(12);
  assert.equal(status(), 'finished');
  assert.equal(posts().length, 2);
});

test('wake: aniq vaqtga task, 24 soatdan uzoq bo\'lsa zanjir', async () => {
  await call(1, 'saveContest', form({ startsAt: '2027-01-01T10:30', endsAt: '2027-01-04T10:00' }));
  assert.deepEqual(queue.map((q) => [q.name, q.opts.delay]), [['tick', 1800]]);
  for (let i = 0; i < 20 && queue.length; i++) {
    const q = queue.shift();
    clock += q.opts.delay;
    await (q.name === 'tick' ? tick : finalize)(q.input);
    if (status() === 'finished') break;
  }
  assert.equal(status(), 'finished');
  assert.ok(clock - parseLocalTime('2027-01-04T10:00') < 5);
  assert.equal(posts().length, 2);
});

test('postlar namunasi faqat adminga boradi', async () => {
  await begin();
  tg.sent.length = 0;
  const { contest } = await call(1, 'overview');
  await call(1, 'preview', { id: contest.id });
  assert.deepEqual(tg.sent.map((m) => m.chat_id), [1, 1, 1]);
  assert.match(tg.sent[2].text, /AirPods/);
  assert.match(tg.sent[1].link_preview_options.url, /img\/start\.jpg$/);
});

test('faol konkursda majburiy kanal qo\'shilmaydi, o\'chirsa bo\'ladi, qayta yoqilmaydi', async () => {
  await call(1, 'addChat', { chat: '@ikkinchi' });
  await call(1, 'saveContest', form({ startsAt: '2027-01-01T11:00' }));
  await call(1, 'setRequired', { chatId: CH2, required: true }); // hali boshlanmagan: mumkin
  await call(1, 'setRequired', { chatId: CH2, required: false });
  clock += 3600; await tick();
  await assert.rejects(call(1, 'setRequired', { chatId: CH2, required: true }), /davom etayotganda/);
  await start(10);
  await call(1, 'setRequired', { chatId: CH, required: false });
  assert.equal((await app(10, { check: true })).subscribed, true);
  await assert.rejects(call(1, 'setRequired', { chatId: CH, required: true }), /davom etayotganda/);
  clock = parseLocalTime('2027-01-02T10:00');
  await tick(); await drain();
  await call(1, 'setRequired', { chatId: CH2, required: true });
});

test('kanal xatosida ball o\'zgarmaydi, admin bir marta ogohlantiriladi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member'); await invite(10, 11);
  tg.fail = (m) => (m === 'getChatMember' ? new BotApiError(403, 'Forbidden: bot is not a member of the channel chat') : null);
  await app(11, { check: true }); await start(11);
  assert.equal(row(10).score, 1);
  assert.equal(tg.sent.filter((m) => m.chat_id === 1).length, 1);
});

test('chetlatish: reytingdan chiqadi, taklifchidan ball olinadi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member'); await invite(10, 11); await invite(11, 12);
  const { contest } = await call(1, 'overview');
  await call(1, 'setBanned', { id: contest.id, userId: 11, banned: true });
  assert.equal(row(10).score, 0);
  assert.equal((await app(11)).me.rank, null);
  assert.deepEqual((await app(10)).top, []);
});

test('Mini App holati va o\'rin', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member'); await invite(10, 11);
  const s = await app(10);
  assert.equal(s.link, 'https://t.me/konkurs_test_bot?start=ref_10');
  assert.deepEqual(s.me, { score: 1, rank: 1, pending: 0, banned: false });
  assert.equal(s.participants, 2);
  const n = await app(50, {}, 'ref_10');
  assert.equal(n.subscribed, false);
  assert.equal(n.channels.length, 1);
  assert.equal(row(50).invited_by, 10);
});

test('admin himoyasi va validatsiya', async () => {
  await assert.rejects(call(2, 'overview'), /Ruxsat/);
  await assert.rejects(call(1, 'constructor'), /Noma'lum/);
  await assert.rejects(call(1, 'saveContest', form({ endsAt: '2027-01-01T09:00' })), /keyin/);
  await assert.rejects(call(1, 'saveContest', form({ winnersCount: 21 })), /20/);
  await assert.rejects(call(1, 'saveContest', form({ announceChatId: -5 })), /kanalini/);
  await begin();
  await assert.rejects(call(1, 'saveContest', form()), /ochiq/);
  await onMyChatMember({ chat: { id: CH2, type: 'channel' }, from: user(77), new_chat_member: { status: 'administrator' } });
  assert.equal((await call(1, 'overview')).chats.length, 1);
});

test('e\'lon yuborilmasa 5 marta urinadi, keyin qo\'lda qayta yuboriladi', async () => {
  tg.fail = (m, p) => (m === 'sendMessage' && p.chat_id === CH ? new BotApiError(403, 'Forbidden') : null);
  await begin();
  for (let i = 0; i < 8; i++) await tick();
  const c = sqlite.prepare('SELECT * FROM contests').get();
  assert.deepEqual([c.start_announced, c.start_attempts], [2, 5]);
  tg.fail = null;
  await call(1, 'resend', { id: c.id, kind: 'start' });
  assert.equal(posts().length, 1);
});

test('tugmalar va reyting xabari', async () => {
  await begin();
  await start(10);
  await press(10, 'check');
  assert.match(tg.sent.find((m) => m.method === 'answerCallbackQuery').text, /tasdiqlanmadi/);
  setMember(CH, 10, 'member');
  await press(10, 'check');
  assert.match(tg.sent.at(-1).text, /ref_10/);
  await press(10, 'top');
  assert.match(tg.sent.at(-1).text, /TOP 10/);
});

test('profil rasmlari: TOP 3, rasmi yo\'q odam, xato va yakundan keyin', async () => {
  tg.photos.clear();
  await begin();
  for (const id of [10, 20]) { await start(id); await member(CH, id, 'member'); }
  await invite(10, 11); await invite(10, 12); await invite(20, 21);
  for (const n of [1, 2, 3, 4, 256]) {
    const b = Uint8Array.from({ length: n }, (_, i) => i);
    assert.equal(toBase64(b), Buffer.from(b).toString('base64'));
  }
  tg.photos.set(10, Uint8Array.from([255, 216, 255]));
  tg.fail = (m) => (m === 'getUserProfilePhotos' ? new BotApiError(429, 'Too Many Requests') : null);
  assert.deepEqual((await photos()).map((p) => p.photo), [null, null]);
  tg.fail = null;
  const got = await photos();
  assert.deepEqual(got.map((p) => p.photo), ['data:image/jpeg;base64,/9j/', null]);
  assert.deepEqual(got.map((p) => p.key), (await app(10)).top.map((u) => u.key));
  assert.deepEqual((await call(1, 'photos', { ids: [10, 20, 'x'] })).map((p) => p.key), [10, 20]);
  await assert.rejects(call(2, 'photos', { ids: [10] }), /Ruxsat/);
  clock = parseLocalTime('2027-01-02T10:00');
  await tick(); await drain();
  assert.deepEqual((await photos()).map((p) => p.key), (await app(10)).last.winners.map((w) => w.key));
});

const write = (id, text) => onMessage({ chat: { id, type: 'private' }, from: user(id), text });
const said = (id) => tg.sent.filter((m) => m.chat_id === id).map((m) => m.text);

test('havola -> /start -> obuna -> Mini App\'da tekshirish: ball va xabar (chat_member kelmasa ham)', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member');
  await start(11, 'ref_10');
  assert.equal((await app(11)).subscribed, false);
  setMember(CH, 11, 'member');
  assert.equal((await app(11, { check: true })).subscribed, true);
  assert.equal(row(10).score, 1);
  assert.equal(said(10).filter((t) => /qo‘shildi/.test(t)).length, 1);
});

test('avval o\'zi ochib, obuna bo\'lmagan odamni keyin do\'sti taklif qilsa, ball beradi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member');
  await app(11);               // havolasiz ochdi
  await start(11, 'ref_10');   // keyin do'stining havolasi
  setMember(CH, 11, 'member');
  await press(11, 'check');
  assert.equal(row(11).invited_by, 10);
  assert.equal(row(10).score, 1);
});

test('taklif hisoblanmasa sababi aytiladi, kutilayotgan do\'st ko\'rinadi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member');
  await start(20); await member(CH, 20, 'member');
  await start(20, 'ref_10');
  assert.match(said(20).at(-1), /allaqachon qatnashyapsiz/);
  assert.equal(row(20).invited_by, null);
  await start(11, 'ref_10');
  assert.match(said(11).at(-1), /Sizni <b>U10<\/b> taklif qildi/);
  assert.equal((await app(10)).me.pending, 1);
  await start(11, 'ref_20');
  assert.match(said(11).at(-1), /avvalroq <b>U10/);
  await start(10, 'ref_11'); // halqa
  assert.equal(row(10).invited_by, null);
  await member(CH, 11, 'member');
  assert.match(said(10).at(-1), /U11<\/b> taklifingiz bilan/);
  assert.equal((await app(10)).me.pending, 0);
  const { contest } = await call(1, 'overview');
  const people = await call(1, 'participants', { id: contest.id, query: '11' });
  assert.equal(people[0].inviter, 'U10');
});

test('hamma xabar: maxsus belgili ism, eng uzun matnlar, teglar joyida', async () => {
  await call(1, 'saveAd', { text: '&'.repeat(200), buttonUrl: '@texno', enabled: true });
  assert.throws(() => checkHtml('<b>x'), /unclosed/);
  assert.throws(() => checkHtml('a < b'), /unescaped/);
  const odd = (id, text) => onMessage({ chat: { id, type: 'private' }, from: user(id, { first_name: `<i>&"${id}` }), text });
  const long = { title: '<'.repeat(100), description: '&'.repeat(1500), winnersCount: 20, prizes: Array(20).fill('>'.repeat(80)) };
  await odd(10, '/start');
  await call(1, 'saveContest', form({ ...long, startsAt: '2027-01-01T11:00' }));
  await odd(10, '/start');
  clock += 3600;
  await odd(10, '/start'); await member(CH, 10, 'member');
  for (let i = 100; i < 125; i++) { await odd(i, '/start'); await member(CH, i, 'member'); }
  for (let i = 100; i < 125; i++) { await odd(500 + i, `/start ref_${i}`); await member(CH, 500 + i, 'member'); }
  await odd(10, '/start ref_10'); await odd(100, '/start ref_10'); await odd(601, '/start ref_101');
  await odd(100, '/top'); await odd(1, '/admin'); await odd(1, '/id');
  await call(1, 'preview', { id: (await call(1, 'overview')).contest.id });
  clock = parseLocalTime('2027-01-02T10:00');
  await tick(); await drain();
  await odd(10, '/start');
  assert.equal(status(), 'finished');
  assert.equal(posts().length, 2);
  assert.equal(tg.sent.filter((m) => m.chat_id === 1 && /yuborilmadi/.test(m.text)).length, 0);
});

test('faqat ochiq kanal ulanadi', async () => {
  const bot = { status: 'administrator', can_post_messages: true };
  tg.chats.set(-3, { id: -3, type: 'channel', title: 'Yopiq', bot });
  tg.chats.set(-4, { id: -4, type: 'supergroup', title: 'Guruh', username: 'guruhcha', bot });
  for (const id of [-3, -4]) {
    await onMyChatMember({ chat: tg.chats.get(id), from: user(1), new_chat_member: { status: 'administrator' } });
  }
  assert.deepEqual((await call(1, 'overview')).chats.map((c) => c.id), [CH]);
  assert.match(said(1).at(-1), /Faqat ochiq/);
  await assert.rejects(call(1, 'addChat', { chat: '@guruhcha' }), /Faqat ochiq/);
  await assert.rejects(call(1, 'addChat', { chat: '-1001234567' }), /@username/);
});

test('kanal rasmi: bor, yo\'q va begona chat', async () => {
  tg.chats.get(CH).photo = { small_file_id: 'chat' };
  assert.deepEqual(await chatPhotos({ ids: [CH, CH2, -99] }), [{ key: CH, photo: 'data:image/jpeg;base64,AQID' }]);
  await call(1, 'addChat', { chat: '@ikkinchi' });
  assert.deepEqual((await call(1, 'chatPhotos', { ids: [CH2] })), [{ key: CH2, photo: null }]);
  await assert.rejects(call(2, 'chatPhotos', { ids: [CH] }), /Ruxsat/);
});

test('tozalash: tasdiqsiz ishlamaydi, kanallar ixtiyoriy, keyin yangi konkurs ochiladi', async () => {
  await begin();
  await start(10); await member(CH, 10, 'member'); await invite(10, 11);
  await assert.rejects(call(2, 'wipe', { confirm: 'tozalash' }), /Ruxsat/);
  await assert.rejects(call(1, 'wipe', {}), /Tasdiqlash/);
  assert.equal(row(10).score, 1);
  const o = await call(1, 'wipe', { confirm: 'tozalash' });
  assert.deepEqual([o.contest, o.history.length, o.chats.length, o.chats[0].required], [null, 0, 1, true]);
  for (const t of ['contests', 'participants', 'users']) assert.equal(sqlite.prepare(`SELECT count(*) n FROM ${t}`).get().n, 0);
  for (const q of queue.splice(0)) await (q.name === 'tick' ? tick : finalize)(q.input); // eski task'lar zarar qilmaydi
  await begin();
  await start(10); await member(CH, 10, 'member'); await invite(10, 11);
  assert.equal(row(10).score, 1);
  assert.equal((await call(1, 'wipe', { confirm: 'tozalash', withChats: true })).chats.length, 0);
});

test('reklama: bot javoblari tagida va ilovada, boshqa joyda yo\'q', async () => {
  const save = (o) => call(1, 'saveAd', { text: 'Yangi <kurs>', buttonUrl: '@texno', buttonText: '', enabled: true, ...o });
  await save();
  assert.match(tg.sent.at(-1).text, /Namuna/);
  tg.sent.length = 0;
  await begin();
  assert.doesNotMatch(posts()[0].text, /Reklama/, 'kanal postiga tushmaydi');
  for (const go of [() => start(10), () => press(10, 'check'), () => write(10, '/top')]) {
    await go();
    const m = tg.sent.at(-1);
    assert.match(m.text, /<b>Reklama<\/b>\nYangi &lt;kurs&gt;$/);
    assert.deepEqual(m.reply_markup.inline_keyboard.at(-1), [{ text: 'Batafsil', url: 'https://t.me/texno' }]);
  }
  await member(CH, 10, 'member'); await invite(10, 11);
  assert.doesNotMatch(said(10).at(-1), /Reklama/, 'do\'st qo\'shildi xabariga tushmaydi');
  assert.deepEqual({ ...(await app(10)).ad, id: 0 }, { id: 0, text: 'Yangi <kurs>', buttonText: 'Batafsil', buttonUrl: 'https://t.me/texno' });
  await save({ enabled: false });
  await start(10);
  assert.doesNotMatch(said(10).at(-1), /Reklama/);
  assert.equal((await app(10)).ad, null);
  assert.equal((await call(1, 'ad')).text, 'Yangi <kurs>', 'o\'chirilsa ham matn saqlanadi');
});

test('reklama: noto\'g\'ri kiritish va Telegram rad etgan holat botni to\'xtatmaydi', async () => {
  const save = (o) => call(1, 'saveAd', { text: 'Matn', enabled: true, ...o });
  await assert.rejects(call(2, 'saveAd', { text: 'x', enabled: true }), /Ruxsat/);
  await assert.rejects(save({ text: ' ' }), /matnini/);
  await assert.rejects(save({ text: 'x'.repeat(201) }), /200/);
  await assert.rejects(save({ buttonUrl: 'javascript:alert(1)' }), /Havola/);
  const bad = (m, p) => (/Reklama/.test(p.text ?? '') ? new BotApiError(400, 'Bad Request: BUTTON_URL_INVALID') : null);
  tg.fail = bad;
  await assert.rejects(save({ buttonUrl: 'https://a.b' }), /qabul qilmadi/);
  assert.equal((await call(1, 'ad')).enabled, false);
  tg.fail = null; await save(); tg.fail = bad;
  await start(10);
  assert.match(said(10).at(-1), /faol konkurs/);
  assert.equal(parseUrl('t.me/a'), 'https://t.me/a');
  assert.equal(parseUrl('salom'), null);
});

test('shubhali o\'sish: belgi chiqadi, adminga bir marta yoziladi, ball o\'zgarmaydi', async () => {
  await begin();
  for (const id of [10, 20]) { await start(id); await member(CH, id, 'member'); }
  for (let i = 0; i < 25; i++) await invite(10, 100 + i); // 25 soniyada 25 do'st, username yo'q
  for (let i = 0; i < 12; i++) { // sekin o'sish, username bor
    await onMessage({ chat: { id: 200 + i, type: 'private' }, from: user(200 + i, { username: `ali${i}` }), text: '/start ref_20' });
    clock += 700;
    await member(CH, 200 + i, 'member');
    sqlite.prepare('UPDATE users SET username = ? WHERE id = ?').run(`ali${i}`, 200 + i);
  }
  const { id } = (await call(1, 'overview')).contest;
  const rows = await call(1, 'participants', { id, query: '' });
  assert.deepEqual(rows.find((r) => r.id === 10).signs, ["10 daqiqada 25 ta do'st", "25 ta do'stdan 25 tasida username yo'q"]);
  assert.deepEqual(rows.find((r) => r.id === 20).signs, []);
  const alerts = () => said(1).filter((t) => /Tekshirib ko‘ring/.test(t));
  store.delete('suspects'); await tick();
  store.delete('suspects'); await tick();
  assert.equal(alerts().length, 1);
  assert.match(alerts()[0], /U10, 25/); assert.doesNotMatch(alerts()[0], /U20/);
  assert.equal(row(10).score, 25);
  const friends = await call(1, 'friends', { id, userId: 10 });
  assert.equal(friends.length, 25);
  await call(1, 'setBanned', { id, userId: friends[0].id, banned: true });
  assert.equal(row(10).score, 24);
  await assert.rejects(call(2, 'friends', { id, userId: 10 }), /Ruxsat/);
});

test('kanal statistikasi: faqat konkurs olib kelganlar, chiqqanlar konkursdan keyin ham', async () => {
  await call(1, 'addChat', { chat: '@ikkinchi' }); await call(1, 'setRequired', { chatId: CH2, required: true });
  await begin();
  setMember(CH, 10, 'member'); // birinchi kanalda avvaldan bor
  await start(10); await member(CH2, 10, 'member');
  await start(11); await member(CH, 11, 'member'); await member(CH2, 11, 'member');
  await start(12); // hech qayerga obuna bo'lmadi
  const live = async () => Object.fromEntries((await call(1, 'overview')).contest.channels.map((c) => [c.id, [c.joined, c.left]]));
  assert.deepEqual(await live(), { [CH]: [1, 0], [CH2]: [2, 0] });
  await member(CH, 10, 'left'); await start(10); await member(CH, 10, 'member'); // eski obunachi chiqib qaytdi
  await member(CH, 11, 'left');
  assert.deepEqual(await live(), { [CH]: [1, 1], [CH2]: [2, 0] });
  await member(CH, 11, 'member');
  assert.deepEqual(await live(), { [CH]: [1, 0], [CH2]: [2, 0] });
  clock = parseLocalTime('2027-01-02T10:00'); await tick(); await drain();
  await member(CH2, 10, 'left'); await member(CH, 12, 'member');
  const past = (await call(1, 'overview')).history[0].channels;
  assert.deepEqual(Object.fromEntries(past.map((c) => [c.id, [c.joined, c.left]])), { [CH]: [1, 0], [CH2]: [2, 1] });
});

test('reklama statistikasi: odam bir marta sanaladi, admin sanalmaydi, yangi matn noldan', async () => {
  const save = (o) => call(1, 'saveAd', { text: 'Kurs', buttonUrl: '@texno', enabled: true, ...o });
  const event = (id, input) => adEvent(input, { initData: { user: user(id) } });
  await save(); await begin();
  const { ad } = await app(10);
  for (const who of [10, 10, 11, 1]) await event(who, { id: ad.id });
  await event(10, { id: ad.id, click: true }); await event(10, { id: 5, click: true });
  await start(10); await start(12); await start(1);
  const stats = async () => ({ ...(await call(1, 'ad')).stats });
  assert.deepEqual(await stats(), { people: 3, app: 2, bot: 2, clicks: 1 });
  await save({ enabled: false }); await save({ buttonText: 'Kirish' });
  assert.equal((await stats()).people, 3, 'yoqib-o\'chirish statistikani o\'chirmaydi');
  await save({ text: 'Boshqa' });
  assert.deepEqual(await stats(), { people: 0, app: 0, bot: 0, clicks: 0 });
});

test('ulashish posti: shaxsiy havola bilan, faqat tasdiqlangan odamga', async () => {
  const go = (id) => share({}, { initData: { user: user(id) } });
  await assert.rejects(go(10), /obuna/);
  await begin({ title: '<'.repeat(100), winnersCount: 20, prizes: Array(20).fill('&'.repeat(80)) });
  await start(10);
  await assert.rejects(go(10), /obuna/);
  await member(CH, 10, 'member');
  assert.deepEqual(await go(10), { id: 'p1' });
  const { result } = tg.sent.at(-1);
  assert.match(result.caption, /va yana 17 ta sovrin/);
  assert.equal(result.reply_markup.inline_keyboard[0][0].url, 'https://t.me/konkurs_test_bot?start=ref_10');
});

test('statistika jadvallari hali yaratilmagan bo\'lsa ham konkurs ishlaydi', async () => {
  const saved = ['chat_joins', 'ad_views'].map((t) => sqlite.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(t).sql);
  sqlite.exec('DROP TABLE chat_joins; DROP TABLE ad_views');
  try {
    await call(1, 'saveAd', { text: 'Kurs', enabled: true });
    await begin();
    await start(10); await member(CH, 10, 'member'); await invite(10, 11);
    assert.equal(row(10).score, 1);
    assert.deepEqual((await call(1, 'overview')).contest.channels, []);
    assert.equal((await call(1, 'ad')).stats, null);
  } finally { for (const s of saved) sqlite.exec(s); }
});
