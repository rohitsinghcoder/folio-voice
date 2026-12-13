# Folio Voice

Interactive visual article reader that turns long-form web articles and AI research blogs into studio-grade narrated experiences with live word-by-word highlighting and synchronized charts, figures, and tables.

**Live App:** [folio-voice-six.vercel.app](https://folio-voice-six.vercel.app)

## Features

- **Full-Article + Visual Extraction** — Renders modern JS-heavy articles (Anthropic, OpenAI, Google DeepMind, `blog.google`, `research.google`, Substack, etc.) with Playwright / Cloudflare Browser Rendering, capturing 2× Retina screenshots of charts, diagrams, and figures anchored to the exact paragraphs that reference them, with URL/SSRF safety validation.
- **Studio-Grade Gemini TTS Narration** — Generates natural narrated audio with `gemini-3.8-flash-tts` (with automatic failover to `gemini-3.8-flash-lite-tts` on quota caps) across 30 studio voices and customizable narration styles, transcoded via FFmpeg to compact 64 kbps M4A (`+faststart`) for instant seeking.
- **Millisecond Word-Level Sync** — Aligns every spoken word with `gemini-3.5-transcribe` so you can click any word, sentence, or chapter to jump straight to that moment—with smooth synced figure switching.
- **Multiple Reading Modes & Visual Stage** — Switch between **Split** (text + live visual stage), **Visuals** (full-height chart stage with studio rail), and **Audio** focus views, plus a zoomable/downloadable figure Lightbox, deep-linked `/read/[id]` URLs, and mobile **PWA Web Share Target** (`/share`) import.
- **Editorial Light & Warm Charcoal Dark Themes** — Warm paper light mode and matte charcoal dark mode, including themed Clerk authentication components.
- **Cross-Device Sync & Shared Caching** — Backed by Neon Postgres (Drizzle ORM) and cloud blob storage so articles, visuals, and chapter audio are cached once and reading progress syncs across devices.

## Tech Stack

- **Frontend / App:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **AI Narration & Alignment:** Google Gemini API (`@google/genai`)
- **Database:** Neon Postgres + Drizzle ORM
- **Media Storage:** Vercel Blob / S3-compatible object storage + `ffmpeg-static`
- **Authentication:** Clerk (`@clerk/nextjs`) with optional `ALLOWED_EMAILS` allowlist
- **Extraction Worker:** Playwright (local) or Cloudflare Workers + Browser Rendering (`cloudflare-extractor/`)

## Local Development

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env.local` and fill in your credentials:

   ```bash
   cp .env.example .env.local
   ```

   Never commit `.env.local` or API keys to git.

3. **Push database schema (if using Neon Postgres)**

   ```bash
   npx drizzle-kit push
   ```

4. **Start the dev server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Project Structure

- `src/app/` — Next.js App Router pages (including `/read/[id]` and PWA `/share`), API routes, metadata, and brand icons
- `src/components/` — Reader workspace, text pane, visual stage, lightbox modal, teleprompter, player dock, share importer, settings, and library UI
- `src/hooks/` — Article library (`useArticleLibrary`), synchronized audio playback (`useAudioPlayback`), and user preferences (`useUserPreferences`)
- `src/db/` — Drizzle ORM Postgres schema and connection helpers
- `src/lib/` — Extraction, URL/SSRF safety guards, Gemini TTS, word alignment, FFmpeg encoding, caching, and auth guards
- `cloudflare-extractor/` — Optional Cloudflare Worker for remote Playwright Browser Rendering in serverless deployments
- `scripts/` — Local utilities for testing extraction/TTS and pre-computing voice previews

## License

MIT — see [LICENSE](LICENSE).
