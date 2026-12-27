# Folio Voice

[Download Folio Voice for Android](https://github.com/rohitsinghcoder/folio-voice/releases/latest/download/Folio-Voice.apk) · [Android build and release guide](android/README.md)

A mobile article reader. Listen to the original text with synchronized figures or collect sources for another app.

<p align="center">
  <a href="docs/screens/cover.webp">
    <img src="docs/screens/cover.webp" width="720" alt="Folio Voice visual article reader on mobile with synced audio waveform preview">
  </a>
</p>

The reader previews use an example article about sound waves with a sample playback position. The chart and highlighted paragraph follow the same passage. The hosted preview is invite-only.

<table>
  <tr>
    <td colspan="3" align="center" valign="top">
      <a href="docs/screens/reader-desktop.webp"><img src="docs/screens/reader-desktop.webp" width="680" alt="Folio Voice desktop split reader showing a sample article about sound waves with highlighted spoken word, synchronized sine-wave chart, and Gemini or Device playback dock"></a><br>
      <sub><strong>Desktop split reader</strong> — Sample sound-waves article with highlighted text, synced chart stage, and Gemini / Device playback dock</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="240">
      <a href="docs/screens/reader-mobile.webp"><img src="docs/screens/reader-mobile.webp" width="195" alt="Folio Voice mobile split reader displaying the synchronized amplitude and frequency chart above the highlighted paragraph and playback bar"></a><br>
      <sub><strong>Mobile reader</strong> — Synced figure stage above highlighted text and playback controls</sub>
    </td>
    <td align="center" valign="top" width="240">
      <a href="docs/screens/folioapp.webp"><img src="docs/screens/folioapp.webp" width="220" alt="Folio Voice mobile landing screen in light theme showing private preview sign-in and editorial mountain artwork"></a><br>
      <sub><strong>Mobile home (light)</strong> — Warm paper theme and invite-only preview sign-in</sub>
    </td>
    <td align="center" valign="top" width="240">
      <a href="docs/screens/folio-dark.webp"><img src="docs/screens/folio-dark.webp" width="220" alt="Folio Voice mobile landing screen in warm charcoal dark theme"></a><br>
      <sub><strong>Mobile home (dark)</strong> — Warm charcoal dark theme</sub>
    </td>
  </tr>
</table>

[View Folio Voice in the portfolio ↗](https://rohit-singh-dev.vercel.app/#project/folio-voice)

## Reading and sharing

1. Paste a website, paper or public X link. On phones with Web Share Target support you can also share a URL to the installed app.
2. Folio uses [FxEmbed](https://github.com/FxEmbed/FxEmbed) for public post IDs. It keeps up to 60 posts by the same author, reads up to five linked sources and captures available images. Videos contribute a still preview. If the first article has no accompanying paper, Folio checks its HTML for up to two related PDFs, including common preprint links. Private, blocked, dynamic or very large sources may be unavailable.
3. Choose **Open reader** for the main article or the book icon beside another article. **Device** uses browser speech and estimated timing, with word boundaries where supported. Some device voices require a network connection. **Gemini** starts with Play and continues automatically. While you listen, it prepares the next chapter, reusing saved audio when available. If generation takes longer than the current chapter, playback resumes as soon as the recording is ready. New recordings use speech quota, including the chapter prepared ahead. Precise word sync uses an additional transcription call for new recordings when enabled. Generating a new voice preview can also use speech quota.
4. **Make one PDF** combines source text, links, images and original paper pages in the browser. Choose **Share PDF** and select an app from the share menu, or download the file and upload it. You can also copy text or links, save individual images and download a paper separately. No Gemini calls are made for collection or export.

Collections stay in this browser under the current account. Clearing site data removes them. Web articles and Gemini narration use the shared cache. Local PDFs can be up to 25 MB, linked PDFs up to 14 MB, with a limit of 60 pages each. PDF.js modules are prepared locally before development and build.

**Live App:** [folio-voice-six.vercel.app](https://folio-voice-six.vercel.app)

## Features

- **Full-Article + Visual Extraction** — Renders modern JS-heavy articles (Anthropic, OpenAI, Google DeepMind, `blog.google`, `research.google`, Substack, etc.) with Playwright / Cloudflare Browser Rendering, capturing 2× Retina screenshots of charts, diagrams, and figures anchored to the exact paragraphs that reference them, with URL/SSRF safety validation.
- **Studio-Grade Gemini TTS Narration** — Generates natural narrated audio with `gemini-3.8-flash-tts` (with automatic failover to `gemini-3.8-flash-lite-tts` on quota caps) across 30 studio voices and customizable narration styles, transcoded via FFmpeg to compact 64 kbps M4A (`+faststart`) for instant seeking.
- **Millisecond Word-Level Sync** — Aligns every spoken word with `gemini-transcribe-1` so you can click any word, sentence, or chapter to jump straight to that moment—with smooth synced figure switching.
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
   npm ci
   npm ci --prefix cloudflare-extractor
   npx playwright install chromium
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env.local` and fill in your credentials:

   ```bash
   cp .env.example .env.local
   ```

   Never commit `.env.local` or API keys to git. For local-only use without Clerk, omit both Clerk keys and bind the server to loopback. Production requires Clerk. Gemini is optional for local import and export. The production database and blob store are not needed for local disk caching.

   Speech uses Gemini 3.8 Flash with Flash-Lite failover on quota errors. Check [project limits](https://aistudio.google.com/rate-limit) before changing billing. The per-user usage guard in the app is separate from Google's project limits.

3. **Push database schema (if using Neon Postgres)**

   ```bash
   npx drizzle-kit push
   ```

4. **Start the dev server**

   ```bash
   npm run dev -- --hostname 127.0.0.1
   ```

   Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Run `npm test`, `npm run typecheck` and `npm run build` to verify changes.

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
