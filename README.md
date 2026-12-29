<div align="center">

# Folio Voice

<p><strong>A visual article reader that narrates long-form posts, threads, and papers with millisecond word sync, live figure switching, and single-PDF source bundling.</strong></p>

<p>
  <a href="https://folio-voice-six.vercel.app"><img src="https://img.shields.io/badge/Live_Preview-Invite_Only-af4527?style=flat-square" alt="Live Preview (Invite Only)"></a>
  <a href="https://github.com/rohitsinghcoder/folio-voice/releases/latest"><img src="https://img.shields.io/github/v/release/rohitsinghcoder/folio-voice?style=flat-square&label=Android&color=3d8c40" alt="Latest Android Release"></a>
  <a href="https://github.com/rohitsinghcoder/folio-voice/actions/workflows/android.yml"><img src="https://img.shields.io/github/actions/workflow/status/rohitsinghcoder/folio-voice/android.yml?style=flat-square&label=Android%20CI" alt="Android CI"></a>
  <a href="https://github.com/rohitsinghcoder/folio-voice/actions/workflows/launch.yml"><img src="https://img.shields.io/github/actions/workflow/status/rohitsinghcoder/folio-voice/launch.yml?style=flat-square&label=Android%2017%20Launch" alt="Android 17 Launch CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-594f46?style=flat-square" alt="MIT License"></a>
</p>

<p>
  <a href="https://folio-voice-six.vercel.app"><strong>Hosted Preview (Invite-Only)</strong></a> ·
  <a href="https://github.com/rohitsinghcoder/folio-voice/releases/latest/download/Folio-Voice.apk"><strong>Download Android APK</strong></a> ·
  <a href="android/README.md">Android Guide</a> ·
  <a href="https://rohit-singh-dev.vercel.app/#project/folio-voice">Portfolio Overview ↗</a>
</p>

<p>
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#how-sync-works">How Sync Works</a> ·
  <a href="#reading-sharing-and-source-export">Reading &amp; Sharing</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#getting-started">Getting Started</a> ·
  <a href="#android-app">Android App</a>
</p>

<br>

<a href="docs/screens/cover.webp">
  <img src="docs/screens/cover.webp" width="780" alt="Folio Voice visual article reader on mobile with synced audio waveform preview">
</a>

</div>

---

Most text-to-speech readers strip out charts, break on JavaScript-heavy engineering blogs, or drift out of sync the moment they hit an equation, acronym, or code block. **Folio Voice** renders the full page to capture 2× Retina figures anchored to their exact paragraphs, narrates complete chapters in uninterrupted Gemini studio takes (or free browser device speech), and keeps every spoken word and chart locked together—while also letting you collect articles, X threads, and linked PDFs into one clean PDF to share anywhere.

## Screenshots

> The reader previews below use a sample article about sound waves at an illustrative playback position—the chart stage and highlighted paragraph follow the same passage. The hosted web preview is invite-only.

### Desktop Split Reader

<p align="center">
  <a href="docs/screens/reader-desktop.webp">
    <img src="docs/screens/reader-desktop.webp" width="840" alt="Folio Voice desktop split reader showing a sample sound-waves article with highlighted spoken word, synchronized sine-wave chart stage, thumbnail strip, and Gemini or Device playback dock">
  </a>
  <br>
  <sub><b>Desktop split workspace</b> — Chapter navigation, live word highlighting, inline figure anchors, synchronized 2× chart stage with <i>Play context</i> &amp; lightbox zoom, and Gemini / Device playback dock</sub>
</p>

### Mobile Reader & Editorial Themes

<div align="center">
<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="docs/screens/reader-mobile.webp">
        <img src="docs/screens/reader-mobile.webp" width="207" alt="Folio Voice mobile split reader displaying the synchronized amplitude and frequency chart above the highlighted paragraph and bottom playback bar">
      </a>
      <br>
      <sub><b>Mobile reader</b> — Collapsible synced figure tray above highlighted prose and Split / Visuals / Audio controls</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screens/folioapp.webp">
        <img src="docs/screens/folioapp.webp" width="232" alt="Folio Voice mobile landing screen in warm paper light theme showing invite-only preview sign-in and editorial mountain artwork">
      </a>
      <br>
      <sub><b>Mobile home (light)</b> — Warm paper light theme and invite-only preview sign-in</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screens/folio-dark.webp">
        <img src="docs/screens/folio-dark.webp" width="232" alt="Folio Voice mobile landing screen in warm charcoal dark theme">
      </a>
      <br>
      <sub><b>Mobile home (dark)</b> — Warm charcoal dark theme with themed Clerk auth UI</sub>
    </td>
  </tr>
</table>
</div>

## Features

- **Full-Article & 2× Visual Extraction** — Renders JS-heavy technical blogs (Anthropic, OpenAI, Google DeepMind, `blog.google`, `research.google`, Substack, and more) using local Playwright Chromium or a remote Cloudflare Browser Rendering Worker at `1440×960` (`deviceScaleFactor: 2`). Blocks trackers and private/SSRF subresources, hides sticky overlays, captures charts as lossless PNG and photos as JPEG, and supports pasting raw/Markdown text (up to 180,000 characters).
- **Studio Gemini Narration + Free Device Voice** — Synthesizes complete chapters via `gemini-3.8-flash-tts` (with automatic failover to `gemini-3.8-flash-lite-tts` on quota/429 errors) across **30 studio voices** (default: `Charon`) and **3 narration styles** (*Editorial Narrator*, *Conversational Tech Brief*, *Deep Focus Documentary*), transcoded via `ffmpeg-static` into 64 kbps mono AAC-LC M4A (`-movflags +faststart`) for instant seeking. Switch to **Device** voice anytime for free browser `SpeechSynthesis` playback.
- **Millisecond Word-Level Sync & Tap-to-Jump** — Optional `gemini-transcribe-1` verbatim timestamps aligned to source DOM blocks with a banded Needleman–Wunsch DP algorithm. Click or tap any word, sentence, or chapter to seek straight to that moment.
- **Three Reading Views & Visual Stage** — Switch between **Split** (text + live figure stage), **Visuals** (full-height chart stage with studio rail), and **Audio** focus views. Includes a zoomable/downloadable figure Lightbox, deep-linked `/read/[id]` URLs, PWA Web Share Target (`/share`), and browser `MediaSession` lock-screen controls with figure artwork.
- **X Threads, Linked Papers & Single-PDF Bundles** — Collect public X posts (via [FxEmbed](https://github.com/FxEmbed/FxEmbed)), linked web articles, and accompanying arXiv/bioRxiv/medRxiv or direct PDFs, then export everything—preserving original searchable paper pages—as one browser-generated PDF without spending any Gemini quota.
- **Shared Caching & Cross-Device Sync** — Backed by Neon Postgres (Drizzle ORM) and Vercel Blob in production—or automatic zero-config disk caching (`data/articles/`) locally—so extracted articles, figures, and chapter audio are cached once and reading progress syncs across devices (flushed via `sendBeacon` on tab hide).

## How Sync Works

### 1. Audio-to-Text Word Alignment

1. **Chapter chunking (`src/lib/extractor.ts`)**: Extracted blocks are grouped into cohesive chapters so Gemini narrates naturally without choppy sentence-by-sentence seams. Chapter 1 is kept compact (~1,150–1,500 chars) for faster cold time-to-first-audio; later chapters run ~3,600–4,400 chars. Code blocks are excluded from spoken narration so prose stays clean and word timing stays exact.
2. **Fast encoding & zero-wait cold start (`src/lib/tts.ts`, `src/lib/audio-encode.ts`)**: Raw 24 kHz mono WAV (~2.88 MB/min) is transcoded via FFmpeg into 64 kbps AAC M4A (~0.48 MB/min, 6× smaller) with `-movflags +faststart` placing the MP4 `moov` atom at byte 0. On cold playback (`waitForAlignment: false`), audio starts immediately with proportional timing while `gemini-transcribe-1` finishes asynchronously via Next.js `after()`; the reader polls and hot-swaps millisecond word timings mid-playback.
3. **Banded Needleman–Wunsch DP (`src/lib/align.ts`)**: Verbatim word timestamps from `gemini-transcribe-1` are aligned monotonically onto original `ArticleBlock` tokens using a globally optimal banded dynamic-programming aligner that handles:
   - **1-to-2 splits** (e.g., `pretraining` ↔ `pre` + `training`, `GPT-4o` ↔ `GPT` + `4o`) and **2-to-1 merges** (`fine` + `tuning` ↔ `finetuning`)
   - **Spoken aliases & abbreviations** (`&` → `and`, `%` → `percent`, `$` → `dollars`, numbers, `Fig.` → `figure`, `vs.` → `versus`)
   - **Small ASR spelling diffs** via bounded edit distance, non-Latin Unicode scripts, and weighted interpolation across unmatched spans
4. **60 fps playback loop (`src/hooks/useAudioPlayback.ts`, `src/lib/word-hit.ts`)**: A `requestAnimationFrame` loop binary-searches `wordTimings` (with an 80 ms visual lead) and updates React state only on word transitions. Clicking or tapping inside a paragraph resolves the nearest word span via `findNearestWordIndex` so taps on inter-word gaps or line spacing never jump back to word 0.

### 2. Contextual Figure Synchronization

- During extraction, each captured figure records its `anchorBlockIndex` in the DOM.
- `bindVisualsToBlocks()` looks back up to two preceding paragraphs for explicit visual cues (`Figure N`, `Fig. N`, `shown below`, `chart below`, `on this plot`, etc.) to pull `activeFromBlock` forward so the figure appears *as the narrator introduces it*.
- Paragraphs that explicitly mention `Figure N` / `Fig. N` bind directly to that numbered figure even if it sits earlier or later in the article.
- As the active spoken block advances, `syncedVisualId` switches the Visual Stage automatically. Selecting any thumbnail manually pauses auto-switching until you resume sync, and **Play context** jumps playback directly to the paragraph introducing that figure.

### Reader Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `←` / `→` | Skip backward / forward 15 seconds |
| `1` / `2` / `3` | Switch to **Split**, **Visuals**, or **Audio** view |

## Reading, Sharing, and Source Export

1. **Import a link or text**: Paste a website URL, PDF paper link, public X post link, or raw/Markdown text. On Android or installed PWAs with Web Share Target support, share any URL directly into **Folio Voice**.
2. **Thread & paper discovery**: For public X post IDs, Folio Voice queries [FxEmbed](https://github.com/FxEmbed/FxEmbed), keeping up to **60 posts** by the same author, opening up to **5 linked sources**, and capturing post images (videos contribute a still preview). If the primary article has no accompanying paper yet, Folio Voice inspects its HTML for up to **2 related PDFs** (including automatic arXiv `/abs/` → `/pdf/` and bioRxiv/medRxiv `.full.pdf` resolution). Private, blocked, dynamic, or very large sources may be unavailable.
3. **Listen with Device or Gemini**: Open the main article with **Open reader** (or the book icon beside any collected article).
   - **Device** uses browser speech synthesis with ≤28-word paragraph-bounded phrases so figures stay aligned, using native word boundary events where supported (some OS/browser voices require a network connection).
   - **Gemini** starts on **Play**, prefetches the next chapter ahead while you listen (reusing cached audio whenever available), and auto-advances seamlessly. If synthesis takes longer than the current chapter, playback resumes as soon as the audio is ready.
   - *Quota transparency*: New Gemini recordings consume speech quota (including the chapter prepared ahead). Enabling precise word sync adds one `gemini-transcribe-1` call for each newly generated chapter. Generating an uncached voice preview can also use speech quota.
4. **Bundle & export**: **Make one PDF** combines source text, links, images, and original searchable PDF paper pages entirely in the browser (`pdfmake` + `pdf-lib`). Use **Share PDF** to hand the file to another app, download the bundle, copy text/links, save individual visuals, or download a linked paper separately. **No Gemini API calls are made for source collection or PDF export.**

### Limits, Storage & Quotas

| Scope | Details |
| :--- | :--- |
| **Collections** | Stored locally in your browser (IndexedDB) under the active account—clearing site data removes them |
| **Shared cache** | Extracted web articles, visuals, and Gemini chapter narration are cached server-side (Neon Postgres + Vercel Blob, or local disk in dev) |
| **PDF limits** | Local PDFs up to **25 MB**; linked remote PDFs up to **14 MB**; maximum **60 pages** each (PDF.js modules prepared locally via `scripts/prepare-pdf.mjs` on `predev`/`prebuild`) |
| **Pasted text** | Up to **180,000 characters** with inline Markdown cleanup and automatic section splitting |
| **App quota guards** | Per-user daily Postgres guards (`usage_events`): 30 extractions/day, 80 TTS chapters/day, 60 link resolutions/day—separate from [Google AI Studio project rate limits](https://aistudio.google.com/rate-limit) |

## Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        WEB["Web & PWA (Next.js 15 · React 19)"]
        AND["Android App (Trusted Web Activity · Share Intent)"]
    end

    subgraph Ingestion["Content Ingestion & Safety"]
        SAFE["URL / SSRF & DNS-Pinning Guard"]
        FX["FxEmbed Thread & Related PDF Discovery"]
        EXT["2x DOM & Visual Extractor (Playwright / Cloudflare Worker)"]
        BIND["Chapter Chunker & Visual Anchor Binder"]
    end

    subgraph Audio["Narration & Alignment Pipeline"]
        TTS["Gemini 3.8 Flash TTS (Flash-Lite 429 Failover)"]
        FF["FFmpeg Encode (64 kbps AAC M4A +faststart)"]
        ALIGN["Gemini Transcribe + Banded Needleman-Wunsch DP"]
        DEV["Browser Device Voice (Web Speech API)"]
    end

    subgraph Storage["Auth, Shared Cache & Storage"]
        AUTH["Clerk Auth + ALLOWED_EMAILS Allowlist"]
        DB[("Neon Postgres + Drizzle ORM")]
        BLOB[("Vercel Blob or Local Disk Cache")]
    end

    AND --> WEB
    WEB --> AUTH
    WEB --> SAFE
    SAFE --> FX
    SAFE --> EXT
    EXT --> BIND
    BIND --> DB
    BIND --> BLOB
    WEB --> DEV
    WEB --> TTS
    TTS --> FF --> BLOB
    TTS --> ALIGN --> DB
```

### Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Web / PWA** | Next.js 15 (App Router), React 19, TypeScript 5.8, Tailwind CSS v4 |
| **Narration & Sync** | Google Gemini API (`@google/genai`) — `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`, `gemini-transcribe-1` |
| **Audio & PDF** | `ffmpeg-static` (64 kbps M4A `+faststart`), `pdfjs-dist`, `pdfmake`, `pdf-lib`, `idb-keyval` |
| **Extraction** | Playwright Chromium (local) or Cloudflare Workers + Browser Rendering (`@cloudflare/playwright`) |
| **Database & Storage** | Neon Postgres (`@neondatabase/serverless`) + Drizzle ORM, Vercel Blob (`@vercel/blob`) or local disk |
| **Authentication** | Clerk (`@clerk/nextjs`) with optional `ALLOWED_EMAILS` invite allowlist |
| **Android** | Trusted Web Activity (`androidbrowserhelper:2.8.0`), Gradle 8.12, JDK 17, Android API 26–36 |

## Getting Started

### 1. Install dependencies

Requires **Node.js 22+**.

```bash
npm ci
npm ci --prefix cloudflare-extractor
npx playwright install chromium
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in only the services you need:

```bash
cp .env.example .env.local
```

> [!IMPORTANT]
> Never commit `.env.local` or API keys to git.
> - **Local-only dev without Clerk**: Omit both Clerk keys and bind Next.js to loopback (`127.0.0.1`). Production builds fail closed and require Clerk.
> - **Zero-cloud local mode**: Neon Postgres and Vercel Blob are optional locally—articles, visuals, and audio cache automatically under `data/articles/`. `GEMINI_API_KEY` is also optional if you only want local extraction, Device voice, and PDF export.
> - **Gemini quotas**: Narration uses `gemini-3.8-flash-tts` with automatic `gemini-3.8-flash-lite-tts` failover on quota errors. Check your [Google AI Studio rate limits](https://aistudio.google.com/rate-limit) before changing billing; the app's per-user Postgres quota guard is separate from Google's project limits.

<details>
<summary><strong>Environment variables reference (<code>.env.example</code>)</strong></summary>

| Variable | Required | Description |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | For Gemini TTS | Google Gemini API key for chapter narration and optional word alignment |
| `GEMINI_TRANSCRIBE_MODEL` | Optional | Transcription model for word timestamps (default: `gemini-transcribe-1`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Production | Clerk publishable key (omit with secret key for loopback-only local dev) |
| `CLERK_SECRET_KEY` | Production | Clerk backend secret key |
| `ALLOWED_EMAILS` | Optional | Comma-separated invite allowlist enforced on all API routes and pages |
| `DATABASE_URL` | Production | Neon Postgres connection string for shared cache, timings, sync, and quotas |
| `BLOB_READ_WRITE_TOKEN` | Production | Vercel Blob token for public visuals and M4A audio (falls back to local disk when unset) |
| `EXTRACTOR_WORKER_URL` | Serverless prod | Deployed Cloudflare Browser Rendering Worker URL (falls back to local Playwright when unset) |
| `EXTRACTOR_SECRET` | With Worker | Shared secret verified in constant time via `x-extractor-secret` header |

</details>

### 3. Push database schema (optional, for Neon Postgres)

```bash
npm run db:push
```

### 4. Start the local dev server

`npm run dev` automatically runs `scripts/prepare-pdf.mjs` (`predev`) to copy matching PDF.js module and worker files into `public/pdfjs/`.

```bash
npm run dev -- --hostname 127.0.0.1
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

### 5. Verify tests, types, and build

```bash
npm test
npm run typecheck
npm run build
```

### Optional: Cloudflare Browser Rendering Worker

For serverless deployments (such as Vercel) where local Playwright Chromium isn't bundled, deploy the worker in [`cloudflare-extractor/`](cloudflare-extractor/wrangler.toml) with Wrangler, set `EXTRACTOR_SECRET` on both Cloudflare and Next.js, and point `EXTRACTOR_WORKER_URL` at the deployed worker. Both the worker and Next.js share the same DOM extraction scripts (`src/lib/extract-scripts.ts`) and SSRF/tracker guards (`src/lib/url-safety.ts`).

## Android App

Folio Voice ships a lightweight signed Android wrapper (**Android 8+ / API 26–36**) built as a Trusted Web Activity (TWA) around the hosted reader:

- **[Download the latest signed APK](https://github.com/rohitsinghcoder/folio-voice/releases/latest/download/Folio-Voice.apk)** · [All Releases](https://github.com/rohitsinghcoder/folio-voice/releases)
- Share any web link or X post directly to **Folio Voice** via Android's share sheet (`ACTION_SEND` → `/share?url=...`).
- Long-press the launcher icon and choose **New collection** (`/?new=1`) to start a fresh source pack.
- The system browser handles sign-in, downloads, speech, and site storage; existing invite allowlist restrictions still apply and no Gemini credentials ship in the APK.
- Every release is verified in CI (`.github/workflows/android.yml` & `.github/workflows/launch.yml`) against `SHA256SUMS.txt`, the Digital Asset Links certificate fingerprint in [`public/.well-known/assetlinks.json`](public/.well-known/assetlinks.json), and an Android 17 emulator launch + share-intent smoke test.

To build and test locally (requires JDK 17 and Android SDK 36 with build-tools `35.0.0` & `36.0.0`):

```bash
cd android && ./gradlew testReleaseUnitTest lintRelease assembleRelease
```

See [`android/README.md`](android/README.md) for signing, release publishing, and Digital Asset Links details.

## Project Structure

```text
folio-voice/
├── src/
│   ├── app/                  # Next.js App Router pages (/, /read/[id], /share) & API routes
│   ├── components/           # ReaderWorkspace, TextPane, VisualStage, LightboxModal, PlayerDock, StudioCover
│   ├── hooks/                # useAudioPlayback (rAF word/figure sync), useArticleLibrary, useUserPreferences
│   ├── db/                   # Drizzle ORM Neon Postgres schema & connection helpers
│   ├── lib/                  # Extractor, SSRF guards, Gemini TTS, Needleman-Wunsch aligner, FFmpeg, FxEmbed, PDF export
│   └── types/                # Shared article, visual, timing, and preference TypeScript interfaces
├── cloudflare-extractor/     # Optional Cloudflare Worker using @cloudflare/playwright Browser Rendering
├── android/                  # Android 8+ Trusted Web Activity wrapper, share intent & Robolectric unit tests
├── public/                   # PWA manifest, service worker, icons, and Digital Asset Links
├── scripts/                  # Unit tests (playback, studio, pasted text), PDF.js prep, TTS & extractor scripts
└── docs/screens/             # Showcase screenshots
```

## License

MIT — see [LICENSE](LICENSE).
