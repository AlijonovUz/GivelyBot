// Admin panel. Bitta endpoint, input.action bo'yicha tarmoqlanadi.
import { EndpointError } from 'sdk';
import { isAdmin, MAX_WINNERS } from '../lib/config.js';
import { now, parseLocalTime } from '../lib/util.js';
import {
  countParticipants, createContest, deleteChat, getChat, getContest, getOpenContest, listChats,
  listFinished, listFriends, moveContest, searchParticipants, setBanned, setChatRequired, updateContest, wipe,
} from '../lib/store.js';
import { getChatPhoto, getPhoto } from '../lib/photo.js';
import { getBot, syncChat } from '../lib/telegram.js';
import { resendAnnouncement, sendPreview } from '../lib/announce.js';
import { getSavedAd, parseUrl, saveAd, sendAdPreview } from '../lib/ads.js';
import { adStats, channelStats, wipeStats } from '../lib/stats.js';
import { warningSigns } from '../lib/suspects.js';
import { advanceQuietly, wake } from '../lib/lifecycle.js';

const fail = (text) => { throw new EndpointError(text); };

function cleanText(value, max, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length > max) fail(`${label} ${max} belgidan oshmasin.`);
  return text;
}

async function readContestInput(input, current) {
  const title = cleanText(input.title, 100, 'Nomi');
  if (!title) fail('Konkurs nomini kiriting.');
  const description = cleanText(input.description, 1500, 'Tavsif');

  const startsAt = current?.status === 'active' ? current.starts_at : parseLocalTime(input.startsAt);
  const endsAt = parseLocalTime(input.endsAt);
  if (startsAt === null || endsAt === null) fail('Boshlanish va tugash vaqtini kiriting.');
  if (endsAt <= startsAt) fail("Tugash vaqti boshlanishdan keyin bo'lsin.");
  if (endsAt <= now()) fail("Tugash vaqti o'tib ketgan.");

  const winnersCount = Number(input.winnersCount);
  if (!Number.isInteger(winnersCount) || winnersCount < 1 || winnersCount > MAX_WINNERS) {
    fail(`G'oliblar soni 1 dan ${MAX_WINNERS} gacha bo'lsin.`);
  }
  const given = Array.isArray(input.prizes) ? input.prizes : [];
  const prizes = Array.from({ length: winnersCount }, (_, i) => cleanText(given[i], 80, 'Sovrin'));

  const chat = await getChat(Number(input.announceChatId));
  if (!chat?.username) fail("E'lon kanalini tanlang.");
  if (!chat.can_post) fail(`Bot “${chat.title}” kanaliga yoza olmaydi. Unga post yozish huquqini bering.`);

  return { title, description, startsAt, endsAt, winnersCount, prizes, announceChatId: chat.chat_id };
}

const ONLY_PUBLIC = "Faqat ochiq (@username bor) kanalni ulash mumkin.";

// "@kanal", "kanal", "https://t.me/kanal" -> "@kanal"
function parseChatRef(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  const m = /^(?:https?:\/\/)?(?:t\.me\/|@)?([A-Za-z]\w{3,31})\/?$/.exec(text);
  return m ? `@${m[1]}` : fail('Kanalning @username nomini yozing.');
}

async function requireContest(id, statuses) {
  const contest = await getContest(Number(id));
  if (!contest || !statuses.includes(contest.status)) fail('Bu konkursda amalni bajarib bo\'lmaydi.');
  return contest;
}

async function overview() {
  await advanceQuietly();
  const contest = await getOpenContest();
  const finished = await listFinished();
  const channels = await channelStats([contest?.id, ...finished.map((c) => c.id)].filter(Boolean));
  return {
    bot: (await getBot()).username,
    maxWinners: MAX_WINNERS,
    chats: (await listChats()).map((c) => ({
      id: c.chat_id, title: c.title, username: c.username, url: c.url,
      botAdmin: c.bot_admin === 1, canPost: c.can_post === 1, required: c.required === 1,
    })),
    contest: contest && {
      id: contest.id, title: contest.title, description: contest.description,
      startsAt: contest.starts_at, endsAt: contest.ends_at, status: contest.status,
      winnersCount: contest.winners_count, prizes: contest.prizes,
      announceChatId: contest.announce_chat_id, startAnnounced: contest.start_announced,
      participants: await countParticipants(contest.id), channels: channels.get(contest.id),
    },
    history: finished.map((c) => ({
      id: c.id, title: c.title, endsAt: c.ends_at, endAnnounced: c.end_announced, channels: channels.get(c.id),
      winners: (c.winners ?? []).map((w) => ({
        place: w.place, name: w.name, username: w.username, userId: w.userId, score: w.score, prize: w.prize,
      })),
    })),
  };
}

const actions = {
  overview,

  async saveContest(input) {
    if (input.id) {
      const current = await requireContest(input.id, ['scheduled', 'active']);
      if (!await updateContest(current.id, await readContestInput(input, current))) {
        fail('Konkurs holati o\'zgardi, sahifani yangilang.');
      }
    } else if (!await createContest(await readContestInput(input))) {
      fail('Avval ochiq konkursni yakunlang.');
    }
    await wake();
    return overview();
  },

  async cancelContest(input) {
    const c = await requireContest(input.id, ['scheduled', 'active']);
    await moveContest(c.id, c.status, 'cancelled');
    return overview();
  },

  async resend(input) {
    const kind = input.kind === 'end' ? 'end' : 'start';
    const c = await requireContest(input.id, kind === 'end' ? ['finished'] : ['active']);
    if (!await resendAnnouncement(c, kind)) fail("E'lon yuborilmadi. Bot kanalda admin ekanini tekshiring.");
    return overview();
  },

  // Ikkala postni namuna sifatida adminning o'ziga yuboradi.
  async preview(input, userId) {
    const c = await requireContest(input.id, ['scheduled', 'active', 'finishing']);
    try {
      await sendPreview(c, userId);
    } catch {
      fail("Namuna yuborilmadi. Avval botga /start yozing.");
    }
    return true;
  },

  async addChat(input) {
    let chat;
    try {
      chat = await syncChat(parseChatRef(input.chat));
    } catch (e) {
      if (e instanceof EndpointError) throw e;
      fail("Kanal topilmadi. Avval botni kanalga admin qiling.");
    }
    if (!chat) fail(ONLY_PUBLIC);
    if (!chat.bot_admin) {
      if (!chat.required) await deleteChat(chat.chat_id);
      fail(`Bot “${chat.title}” kanalida admin emas.`);
    }
    return overview();
  },

  async setRequired(input) {
    const id = Number(input.chatId);
    if (!await getChat(id)) fail('Kanal topilmadi.');
    if (input.required === true) {
      // Ishtirokchilar sezmay qolmasin: qoida konkurs o'rtasida o'zgarmaydi.
      if (['active', 'finishing'].includes((await getOpenContest())?.status)) {
        fail("Konkurs davom etayotganda majburiy kanal qo'shib bo'lmaydi.");
      }
      let chat;
      try {
        chat = await syncChat(id);
      } catch {
        fail("Kanalga ulanib bo'lmadi. Bot admin ekanini tekshiring.");
      }
      if (!chat) fail(ONLY_PUBLIC);
      if (!chat.bot_admin) fail(`Bot “${chat.title}” kanalida admin emas.`);
    }
    await setChatRequired(id, input.required === true);
    return overview();
  },

  async participants(input) {
    const c = await requireContest(input.id, ['active', 'finishing', 'finished']);
    const rows = await searchParticipants(c.id, cleanText(input.query, 64, 'Qidiruv'));
    const signs = await warningSigns(c.id, rows.map((p) => p.user_id));
    return rows.map((p) => ({
      id: p.user_id, name: p.first_name, username: p.username, score: p.score,
      invited: p.invited, inviter: p.inviter, subscribed: p.verified === 1, banned: p.banned === 1,
      signs: signs.get(p.user_id) ?? [],
    }));
  },

  async friends(input) {
    const c = await requireContest(input.id, ['active', 'finishing', 'finished']);
    return (await listFriends(c.id, Number(input.userId))).map((p) => ({
      id: p.user_id, name: p.first_name, username: p.username, joinedAt: p.joined_at,
      subscribed: p.verified === 1, banned: p.banned === 1,
    }));
  },

  // Boshqaruvdagi ro'yxatlar uchun profil rasmlari, bir so'rovda 10 tagacha.
  async photos(input) {
    const ids = (Array.isArray(input.ids) ? input.ids : []).filter(Number.isSafeInteger).slice(0, 10);
    return Promise.all(ids.map(async (id) => ({ key: id, photo: await getPhoto(id) })));
  },

  async chatPhotos(input) {
    const ids = Array.isArray(input.ids) ? input.ids : [];
    const chats = (await listChats()).filter((c) => ids.includes(c.chat_id)).slice(0, 10);
    return Promise.all(chats.map(async (c) => ({ key: c.chat_id, photo: await getChatPhoto(c.chat_id) })));
  },

  async ad() {
    const ad = await getSavedAd();
    return ad ? { ...ad, stats: await adStats(ad.id ?? 0) } : { text: '', buttonText: '', buttonUrl: '', enabled: false };
  },

  async saveAd(input, userId) {
    const enabled = input.enabled === true;
    const text = cleanText(input.text, 200, 'Reklama matni');
    if (!text) fail('Reklama matnini yozing.');
    const link = cleanText(input.buttonUrl, 300, 'Havola');
    const buttonUrl = link ? parseUrl(link) : '';
    if (buttonUrl === null) fail("Havola noto'g'ri. Masalan: @kanal yoki https://sayt.uz");
    const ad = { text, buttonUrl, buttonText: buttonUrl ? cleanText(input.buttonText, 30, 'Tugma matni') || 'Batafsil' : '', enabled };
    if (enabled) {
      try {
        await sendAdPreview(ad, userId);
      } catch (e) {
        if (e.code === 403) fail('Avval botga /start yozing.');
        fail(`Telegram bu reklamani qabul qilmadi: ${e.description ?? e.message}`);
      }
    }
    const saved = await saveAd(ad);
    return { ...saved, stats: await adStats(saved.id) };
  },

  async wipe(input) {
    if (input.confirm !== 'tozalash') fail('Tasdiqlash uchun “tozalash” deb yozing.');
    await wipe(input.withChats === true);
    await wipeStats();
    return overview();
  },

  async setBanned(input) {
    const c = await requireContest(input.id, ['active', 'finishing']);
    if (!await setBanned(c.id, Number(input.userId), input.banned === true)) fail('Ishtirokchi topilmadi.');
    return true;
  },
};

export default async function (input, ctx) {
  if (!isAdmin(ctx.initData.user.id)) throw new EndpointError("Ruxsat yo'q.", { code: 'FORBIDDEN' });
  if (!Object.hasOwn(actions, input.action)) throw new EndpointError("Noma'lum amal.");
  return actions[input.action](input, ctx.initData.user.id);
}
