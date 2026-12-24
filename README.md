# DadRocks.FM

A private, PIN-gated family radio web app built for sharing songs with short DJ voice intros, original recordings, and zero-friction playback across streaming services.

## What It Does
- **Voice-First Song Drops:** Record a quick DJ intro (or share an original guitar, vocal, or spoken-word take) and drop it on air.
- **Universal Music Links:** Search any track or paste a link from Amazon Music, Apple Music, Spotify, YouTube Music, Tidal, or YouTube. Each listener picks their own app once and every track opens directly in it.
- **Tag-Weighted Rotation:** Tag specific listeners when dropping a song so it queues up first for them and gets 3x rotation weight.
- **30-Day Rotation + The Vault:** Regular drops cycle off after 30 days to keep the station fresh and storage lean. Favorite tracks can be locked permanently in The Vault.
- **Built for Mobile:** Single-element HTML5 audio with Media Session lock-screen controls, iOS/Android codec detection, and PWA home-screen support.

## Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, vite-plugin-pwa (hosted on GitHub Pages)
- **Backend:** Supabase (Postgres with PIN-gated RLS, Storage for voice notes, and a resolve-music Edge Function with iTunes, MusicBrainz, and YouTube Data API v3 lookup)
- **Maintenance:** Scheduled GitHub Action every 3 days to keep the database active and prune expired audio files

## Local Development
Create a .env.local file in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_publishable_key
```

Then run:

```bash
npm install --legacy-peer-deps
npm run dev
```

## Deployment
Pushing to main triggers .github/workflows/deploy.yml to build and publish dist/ to GitHub Pages using repository secrets (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY).