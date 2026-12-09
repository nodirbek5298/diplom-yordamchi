# Bitiruv — pullik sayt serveri

Cloudflare Worker `bitiruv` (https://bitiruv.qalandarovnodir45.workers.dev).

- Maxfiy kalitlar Cloudflare panelida (Settings → Variables and Secrets): `TG_TOKEN`, `GEMINI_KEY`.
- D1 baza: `bitiruv-db`.
- `public/index.html` — sahifa. Hozircha u demo artifactdan olinadi ("Bitiruv — pullik demo"), keyingi bosqichda bu yerga qo'shiladi.
- Joylash: `npx wrangler deploy` (CLOUDFLARE_API_TOKEN va CLOUDFLARE_ACCOUNT_ID bilan).
