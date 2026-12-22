# GivelyBot

Telegram Serverless'da ishlaydigan referral konkurs boti va Mini App. Server kerak emas.

## Ishga tushirish

Node.js 18+ kerak (`npm test` uchun 22.15+).

1. @BotFather → botingiz → Serverless: yoqing. CLI Access bo'limidan access token oling.
2. Shu papkada:

   ```bash
   npm install
   npm run setup
   ```

   `setup` ketma-ket login (token so'raydi), push va migrate qiladi.
3. `push` chiqargan Mini App manzili `tgcloud/lib/config.js` dagi `MINI_APP_URL` bilan bir xilligini tekshiring. Farq qilsa, almashtirib qayta push qiling.
4. Botga `/admin` yozing. Boshqaruv bo'limida:
   - botni ochiq (@username bor) kanallarga admin qiling, e'lon kanalida post yozish huquqi kerak;
   - kerakli kanallarni "Majburiy qilish" bilan belgilang;
   - konkurs yarating.

## Avtomatik deploy (GitHub Actions)

Repo → Settings → Secrets and variables → Actions bo'limida `TGCLOUD_TOKEN` secret'ini yarating.
Shundan keyin `main` ga har push'da test, deploy va migrate o'zi ishlaydi (`.github/workflows/deploy.yml`).
Bunda `npm run setup` kerak emas. Kodni faqat repo orqali o'zgartiring: `--force` bulutdagi o'zgarishlarni bosib ketadi.

## Tekshirish

`npx tgcloud webhook` (chat_member update'lari yoqilganmi) va `npx tgcloud tasks` (`tick` jadvali).

## Tuzilishi

| Joy | Vazifasi |
|---|---|
| `tgcloud/schema.js` | Jadvallar |
| `tgcloud/lib/store.js` | Hamma SQL so'rovlar |
| `tgcloud/lib/telegram.js` | Obunani tekshirish, kanal ulash |
| `tgcloud/lib/lifecycle.js` | Boshlash, tugatish, g'oliblarni aniqlash (cron'siz ham ishlaydi) |
| `tgcloud/lib/announce.js` | Kanal e'lonlari |
| `tgcloud/lib/ads.js` | Reklama matni: bot javoblari tagida va ilova bannerida |
| `tgcloud/lib/stats.js` | Kanal va reklama statistikasi |
| `tgcloud/lib/suspects.js` | Shubhali o'sish belgilari, chegaralari ham shu yerda |
| `tgcloud/handlers/` | Bot xabarlari, kanalga kirish-chiqish |
| `tgcloud/endpoints/` | Mini App API: `state`, `photos`, `chatPhotos`, `admin` |
| `tgcloud/tasks/` | `tick` holatni vaqtga qarab yurgizadi, `finalize` yakuniy tekshiruv |
| `webapp/` | Mini App, build kerak emas |

Qoidalar va tradeoff'lar: [docs/design.md](docs/design.md).

## Test

`npm test` lokal SDK mock va haqiqiy SQLite bilan ishlaydi. Telegram'ga ulanmaydi.
