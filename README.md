# Bitiruv — diplom ishi yordamchisi

Tekin, ro'yxatdan o'tishsiz ishlaydigan, o'zbek naqshli dizayndagi diplom ishi va taqdimot yordamchisi.
Bosh sahifada ikkita bo'lim bor: **📘 Diplom ishi** (`#diplom`) va **📊 Taqdimot** (`#taqdimot`).

## Imkoniyatlar

- **4 qadam:** mavzu → reja → titul varag'i → yozish
- **Reja:** 2–3 bob, har bobda 2–3 paragraf; AI tuzadi, nomlarni o'zgartirish mumkin
- **Matn:** kirish (dolzarblik, maqsad, vazifalar...), boblar, xulosa, taklif va tavsiyalar, adabiyotlar
- **Jadval va diagrammalar** amaliy boblarga avtomatik joylashadi, raqamlanadi
- **4 til:** o'zbek (lotin va kirill), rus, ingliz — sarlavhalar ham shu tilda
- **Bitta bo'limni qayta yozish** (↻) — boshqa bo'limlardagi tahrirlar saqlanadi
- **Avtomatik saqlash:** yozilgan qismlar va qo'lda qilingan tahrirlar brauzerda saqlanadi, uzilsa davom ettiriladi
- **Yuklab olish:** haqiqiy Word (.docx) — A4, GOST hoshiyalar, sahifa raqamlari, diagrammalar rasm sifatida; eski .doc va PDF
- **AI:** tekin (Pollinations) yoki o'z kalitingiz (OpenAI, Gemini, Claude) — kalit faqat brauzerda saqlanadi

## Taqdimot

- Mavzu, slaydlar soni (6–15), maqsad (himoya, seminar, konferensiya), til va 5 xil dizayn
- **Dizaynli tartiblar:** rasm o'ngda/chapda, raqamli kartochkalar, bosqichlar, katta raqam (statistika), ro'yxat — avtomatik almashadi yoki qo'lda tanlanadi
- **Rasmlar:** har slaydga mavzuga mos rasm — Gemini kaliti bo'lsa Gemini chizadi, bo'lmasa Wikimedia Commons'dan erkin fotosurat olinadi; titulda fon rasm; 🖼 rasmni almashtirish, 📁 o'z rasmingizni qo'yish
- **Diplom ishidan olish:** mavzu, ism, reja va diplom xulosasi taqdimotga avtomatik o'tadi
- Har bir slayd: sarlavha, 3–5 punkt va ma'ruzachi izohi; titul va «rahmat» slaydlari avtomatik
- Slaydni o'zida tahrirlash, qayta yozish (↻), o'chirish, tartibini o'zgartirish, yangi slayd qo'shish
- **Yuklab olish:** PowerPoint (.pptx, izohlar bilan) va PDF

## Tuzilma

```
index.html        sahifa
css/style.css     dizayn
js/util.js        yordamchi funksiyalar, til matnlari
js/ai.js          AI xizmatlari
js/doc.js         reja, titul, jadval va diagrammalar
js/export.js      .docx / .doc eksport
js/app.js         diplom ishi: qadamlar, yozish, saqlash
js/slides.js      taqdimot: slaydlar, .pptx va PDF
js/router.js      bosh sahifa va bo'limlar orasida o'tish
```

Hech qanday yig'ish (build) kerak emas: fayllarni istalgan statik hostingga (GitHub Pages, Netlify) joylang.
