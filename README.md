# Jaabo Express — demo website

Static site for Jaabo Express LLC (USDOT 4209336 · MC 1625233), with an online CDL driver application.

- `index.html` — home page (services, safety, careers, quote form)
- `apply.html` + `apply.js` — 7-step DOT driver application with CDL / medical card uploads and e-signature
- `admin.html` — staff page to view submissions (passcode protected)
- `config.js` — backend URL (Supabase Edge Functions; no secret keys in the site)
- `supabase/functions/` — source of the two backend functions (`jaabo-submit`, `jaabo-admin`)

Hosting: GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).
