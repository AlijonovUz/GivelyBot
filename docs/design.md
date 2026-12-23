# Konkurs bot: dizayn

## Maqsad
Referral konkurs boti. Kim ko'p do'st taklif qilsa, o'sha g'olib. Bot ko'p marta, ketma-ket konkurslar uchun ishlatiladi.

## Qoidalar
- Ball har konkursda 0 dan boshlanadi. `(contest_id, user_id)` yagona: bir odam bir konkursda faqat bir marta va bitta taklifchiga hisoblanadi.
- Ball do'st barcha majburiy kanallarga obuna bo'lganda yoziladi. Chiqib ketsa olinadi, qaytsa tiklanadi.
- O'zini taklif qilish, shu konkursda allaqachon qatnashayotgan odamni taklif qilish va ikki kishining bir-birini taklif qilishi ball bermaydi.
- Botni avval havolasiz ochgan, lekin obunasi tasdiqlanmagan odamni keyin taklif qilish mumkin.
- Reytingda turish uchun ishtirokchining o'zi ham obuna bo'lishi kerak.
- Ball teng bo'lsa, shu natijaga oldin yetgan yuqori turadi.
- Konkurs davom etayotganda majburiy kanal qo'shib bo'lmaydi, olib tashlasa bo'ladi.
- Shubhali o'sish faqat belgi: bot o'zi hech kimni chetlatmaydi.
- Sovrinli o'rinda belgisi bor odam bo'lsa, konkurs `finishing` holatida qoladi: natija admin qaroridan keyin chiqadi.
- Har bir o'ringa eng kam do'st soni qo'yiladi (`minimums`). Shartni bajarmagan odam bajargan eng yuqori sovrinini oladi, qolgan sovrin egasiz qoladi (`lib/prizes.js`).
- Vaqt, sovrin yoki shart o'zgarsa, ishtirokchilarga shaxsiy xabar 25 tadan boradi (`lib/notice.js`).
- Boshlanish posti kanalga qadaladi, konkurs tugasa olinadi.
- Konkurs tahrirlansa, kanaldagi boshlanish posti ham tahrirlanadi. Post raqami `kv`da, jadvalda emas.
- Kanal statistikasi konkursga kirganda kanalda bo'lmagan, keyin obuna bo'lganlarni sanaydi.
- Statistikadagi xato konkursni to'xtatmaydi (`quiet`).
- Bir vaqtda bitta konkurs (rejalashtirilgan, faol yoki yakunlanayotgan).

## Holatlar
`scheduled -> active -> finishing -> finished`, yoki `cancelled`.
Holatni `lifecycle.advance()` almashtiradi. U uch joydan chaqiriladi: aniq vaqtga qo'yilgan task, har daqiqalik cron va foydalanuvchi bot yoki ilovani ochganda. Bittasi to'xtasa ham konkurs yuradi.
`finishing` paytida `finalize` g'oliblikka da'vogarlar va ularning do'stlari obunasini qayta tekshiradi: TOP N ichida tekshirilmagan odam qolmaguncha.

## Ball nega drift bo'lmaydi
SDK hujjatida transaction yo'q. Shuning uchun `score = score + 1` ishlatilmaydi: ball har safar bitta SQL bilan `participants` jadvalidan qayta sanaladi. Yakunda hammasi yana bir marta sanaladi.

## Ko'rib chiqilgan yondashuvlar
1. **Serverless + build'siz Mini App (tanlandi).** Hosting yo'q, dependency yo'q.
2. Serverless + React/Vite. UI kattalashsa mos, hozir ortiqcha build qadami.
3. NestJS + PostgreSQL + VPS. To'liq nazorat, lekin server xarajati va parvarishi bor.

## Kirmaydi (v1)
To'lov, parallel konkurslar, captcha, "faqat yangi foydalanuvchi" sozlamasi.
