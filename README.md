# Bitiruv — diplom ishi yordamchisi

Tekin, ro'yxatdan o'tishsiz ishlaydigan, o'zbek naqshli dizayndagi diplom ishi yordamchisi.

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

## Tuzilma

```
index.html        sahifa
css/style.css     dizayn
js/util.js        yordamchi funksiyalar, til matnlari
js/ai.js          AI xizmatlari
js/doc.js         reja, titul, jadval va diagrammalar
js/export.js      .docx / .doc eksport
js/app.js         qadamlar, yozish jarayoni, saqlash
```

Hech qanday yig'ish (build) kerak emas: fayllarni istalgan statik hostingga (GitHub Pages, Netlify) joylang.
