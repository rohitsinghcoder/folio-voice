"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { get, set, setMany, delMany, keys } from "idb-keyval";
import {
  AudioLines,
  ClipboardPaste,
  ChevronRight,
  Library,
  ArrowRight,
  FileUp,
  Text,
  Link2,
  Moon,
  Sun,
  Plus,
  X,
  LoaderCircle,
  FileDown,
  Headphones,
  BookOpen,
  FileText,
  Globe,
  Share2,
  Trash2,
  Check,
} from "lucide-react";
import {
  asSource,
  type Notebook,
  type Source,
  type Point,
  sourceLinks,
  words,
} from "@/lib/studio";
import { collectLink, request } from "@/lib/collect";
import { extractLinkInput } from "@/lib/input-kind";
import { figures, jpeg } from "@/lib/source-images";
import type { ArticleSummary, ExtractedArticle } from "@/types/article";
import { StudioCover } from "./StudioCover";
import "./studio.css";

interface Props {
  mode: "signed-out" | "signed-in";
  darkMode: boolean;
  onToggleDarkMode: () => void;
  owner?: string;
  library?: ArticleSummary[];
  onRefresh?: () => void;
  onSelectArticle?: (id: string) => void;
  onOpenLibrary?: () => void;
}

function blank(): Notebook {
  return {
    id: crypto.randomUUID(),
    sources: [],
  };
}

function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="fv-sheet" aria-label={title} onCancel={close}>
      <header className="fv-between">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}

function download(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function Cover() {
  return (
    <div className="fv-sample">
      <StudioCover />
      <div className="fv-sample-body">
        <div className="fv-label">How it works</div>
        <h2>Read with your ears.</h2>
        <p>
          Listen to the original article while the text and figures follow
          along. Use your device voice for free or choose Gemini chapter by
          chapter.
        </p>
      </div>
    </div>
  );
}

export function HomeLanding(props: Props) {
  const signedIn = props.mode === "signed-in";
  return (
    <div className="fv reader-scroll">
      <header className="fv-head">
        <div className="fv-width fv-between">
          <div className="fv-logo">
            <span>
              <AudioLines />
            </span>
            Folio Voice
          </div>
          <nav className="fv-row">
            {signedIn && (
              <button onClick={props.onOpenLibrary}>
                <Library /> Library
              </button>
            )}
            <button aria-label="Toggle theme" onClick={props.onToggleDarkMode}>
              {props.darkMode ? <Sun /> : <Moon />}
            </button>
            {signedIn ? (
              props.owner !== "local-dev" && <UserButton />
            ) : (
              <SignInButton mode="modal">
                <button>Sign in</button>
              </SignInButton>
            )}
          </nav>
        </div>
      </header>
      {signedIn ? (
        <Studio {...props} key={props.owner} />
      ) : (
        <main className="fv-width fv-grid fv-hero">
          <div className="fv-stack">
            <div className="fv-label">Visual reader</div>
            <h1>
              Listen to the story <em>behind the charts.</em>
            </h1>
            <p>
              Paste a link, X thread, or any text. Listen to the original words
              with live highlights and figures, or share collected sources as
              one PDF.
            </p>
            <SignInButton mode="modal">
              <button className="fv-btn primary">
                Sign in to start <ArrowRight />
              </button>
            </SignInButton>
            <small>Private preview · Invited accounts only</small>
          </div>
          <Cover />
        </main>
      )}
    </div>
  );
}

function Studio({ owner, library = [], onSelectArticle, onRefresh }: Props) {
  const prefix = "folio-studio:" + owner + ":";
  const [book, change] = useState<Notebook>({
    id: "",
    sources: [],
  });
  const [saved, saveList] = useState<
    { id: string; title: string; status: string }[]
  >([]);
  const [url, setUrl] = useState("");
  const [inputMode, setInputMode] = useState<"link" | "text">("link");
  const [noteTitle, setNoteTitle] = useState("");
  const linkInput = useRef<HTMLInputElement>(null);
  const pasteAreaRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState("");
  const [more, setMore] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, status] = useState("");
  const [error, warn] = useState("");
  const [storageWarning, setStorageWarning] = useState(false);
  const [share, setShare] = useState<File>();
  const [dialog, show] = useState<"library" | Point | null>(null);
  const [canShare, setCanShare] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const { sources } = book;
  const storageFailed = () => setStorageWarning(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      let initial = blank();
      try {
        const ids = (await keys<string>()).filter(
          (k) => typeof k === "string" && k.startsWith(prefix),
        );
        const summaries = [];
        for (const id of ids) {
          if (cancelled) return;
          const summaryKey = "summary:" + id;
          const summary = await get<ReturnType<typeof describe>>(summaryKey);
          if (summary) {
            summaries.push(summary);
            continue;
          }
          const b = await get<Notebook>(id);
          if (b) {
            summaries.push(describe(b));
            await set(summaryKey, describe(b)).catch(storageFailed);
          }
        }
        if (!cancelled) saveList(summaries);
        const newCollection =
          new URLSearchParams(location.search).get("new") === "1";
        const current = newCollection ? null : localStorage.getItem(prefix);
        if (newCollection && !cancelled)
          history.replaceState(history.state, "", "/");
        if (current)
          initial = (await get<Notebook>(prefix + current)) || initial;
      } catch {
        storageFailed();
      }
      const source = new URLSearchParams(location.search).get("source");
      if (source) {
        try {
          const a = await (
            await request("/api/articles/" + encodeURIComponent(source))
          ).json();
          initial = { ...blank(), sources: [asSource(a.article)] };
          if (!cancelled) history.replaceState(history.state, "", "/");
        } catch {
          if (!cancelled)
            warn("Couldn’t load the shared link. Try your library.");
        }
      }
      if (!cancelled) {
        let shared: string | null = null;
        try {
          shared = sessionStorage.getItem("folio-incoming-link");
          if (shared) sessionStorage.removeItem("folio-incoming-link");
        } catch {}
        if (shared) {
          const fresh = blank();
          change(fresh);
          setReady(true);
          void importLink(shared, fresh);
          return;
        }
        change(initial);
        setReady(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [prefix]);

  function describe(b: Notebook) {
    return {
      id: b.id,
      title: b.sources.find((s) => s.articleId)?.title || b.sources[0].title,
      status: b.sources.length + " sources",
    };
  }
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(prefix, book.id);
    } catch {
      storageFailed();
    }
    if (!sources.length) {
      void delMany([prefix + book.id, "summary:" + prefix + book.id]).catch(
        storageFailed,
      );
      saveList((list) => list.filter((x) => x.id !== book.id));
      return;
    }
    saveList((list) => [
      describe(book),
      ...list.filter((x) => x.id !== book.id),
    ]);
    void setMany([
      [prefix + book.id, book],
      ["summary:" + prefix + book.id, describe(book)],
    ]).catch(storageFailed);
  }, [book, prefix, ready, sources]);

  async function run(label: string, task: () => Promise<void>) {
    if (busy) return;
    status(label);
    warn("");
    try {
      await task();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Try again.");
    } finally {
      status("");
    }
  }
  function open(b: Notebook) {
    change(b);
    setShare(undefined);
    setUrl("");
    setMore(false);
    warn("");
    document.querySelector(".fv")?.scrollTo(0, 0);
  }
  function revise(changes: Partial<Notebook>) {
    change({ ...book, ...changes });
    setShare(undefined);
    warn("");
  }
  function add(s: Source) {
    if (sources.length >= 6)
      throw new Error("Start a new collection for more than six sources.");
    if (s.articleId && sources.some((a) => a.articleId === s.articleId))
      throw new Error("That link is already here.");
    if (!s.pages.length)
      throw new Error("No text or figures found. Try a PDF.");
    revise({ sources: [...sources, s] });
    show(null);
    setNotes("");
    setNoteTitle("");
    setUrl("");
  }
  function addLink(id?: string) {
    show(null);
    if (!id) {
      const trimmed = url.trim();
      if (!trimmed) return;
      const link = extractLinkInput(trimmed);
      if (link) {
        void importLink(link, book);
      } else {
        setInputMode("text");
        setNotes(trimmed);
        setUrl("");
        warn("");
        requestAnimationFrame(() => pasteAreaRef.current?.focus());
      }
      return;
    }
    void run("Opening article…", async () => {
      const { article } = await (
        await request("/api/articles/" + encodeURIComponent(id))
      ).json();
      add(asSource(article));
    });
  }

  async function importPastedText(openReader: boolean) {
    const trimmed = notes.trim();
    if (!trimmed) return;
    await run("Preparing text for reader…", async () => {
      const { article } = (await (
        await request("/api/articles", {
          text: trimmed,
          ...(noteTitle.trim() ? { title: noteTitle.trim() } : {}),
        })
      ).json()) as { article: ExtractedArticle };
      onRefresh?.();
      if (openReader) {
        setNotes("");
        setNoteTitle("");
        setMore(false);
        onSelectArticle?.(article.id);
        return;
      }
      add(asSource(article));
      setMore(false);
      requestAnimationFrame(() =>
        result.current?.scrollIntoView({ block: "start" }),
      );
    });
  }

  async function pasteIntoNotes() {
    try {
      const raw = (await navigator.clipboard.readText()).trim();
      if (!raw) throw new Error();
      setNotes(raw);
      warn("");
      requestAnimationFrame(() => pasteAreaRef.current?.focus());
    } catch {
      warn("Tap inside the text box and paste directly.");
      pasteAreaRef.current?.focus();
    }
  }

  async function importLink(link: string, draft: Notebook) {
    await run("Looking up the link and author’s replies…", async () => {
      const collected = await collectLink(link, draft.sources, status);
      const next = {
        ...draft,
        sources: [...draft.sources, ...collected.sources],
        notices: collected.notices,
      };
      change(next);
      setShare(undefined);
      setUrl("");
      onRefresh?.();
      setMore(false);
      requestAnimationFrame(() =>
        result.current?.scrollIntoView({ block: "start" }),
      );
    });
  }

  async function pasteLink() {
    try {
      const raw = (await navigator.clipboard.readText()).trim();
      if (!raw) throw new Error();
      const link = extractLinkInput(raw);
      if (link) {
        await importLink(link, book);
      } else {
        setInputMode("text");
        setNotes(raw);
        warn("");
        requestAnimationFrame(() => pasteAreaRef.current?.focus());
      }
    } catch {
      warn("Paste a link or switch to Paste text to continue.");
      linkInput.current?.focus();
    }
  }
  function pack() {
    void run("Combining the articles, figures and papers…", async () => {
      const { exportSources } = await import("@/lib/source-export");
      const file = await exportSources(sources);
      setShare(file);
      const supported = !!navigator.canShare?.({ files: [file] });
      setCanShare(supported);
      if (!supported) download(file);
    });
  }
  function copy(linksOnly: boolean) {
    void run("Copying…", async () => {
      const value = linksOnly
        ? sourceLinks(sources).join("\n")
        : sources
            .map((s) =>
              [
                s.title,
                s.url,
                ...s.pages.map((p) =>
                  [p.link, p.text, p.caption, ...(p.links || [])]
                    .filter(Boolean)
                    .join("\n"),
                ),
              ]
                .filter(Boolean)
                .join("\n\n"),
            )
            .join("\n\n");
      await navigator.clipboard.writeText(value);
      setCopied(linksOnly ? "Links copied" : "Text copied");
      setTimeout(() => setCopied(""), 2300);
    });
  }
  const inspect =
    typeof dialog === "object" && dialog ? sources[dialog.source - 1] : null;
  const recent = saved.filter((x) => x.id !== book.id);
  const primary = sources.find((s) => s.articleId);
  const lastRead = library.find(
    (a) => (a.playbackTimeSec || 0) > 0 || (a.activeSectionIndex || 0) > 0,
  );
  const isPdf = (source: Source) => !!(source.isPdf || source.pdfUrl);

  const photos = Array.from(figures(sources)).filter(
    ([, ref]) => !isPdf(sources[ref.source - 1]),
  );
  const selectedPdf =
    inspect && isPdf(inspect) && dialog && typeof dialog === "object"
      ? dialog
      : null;
  const disabled = !!busy || !ready;
  const noteWordCount = notes.trim() ? words(notes) : 0;
  const noteMinutes = noteWordCount
    ? Math.max(1, Math.round(noteWordCount / 165))
    : 0;
  const controls = (
    <div className="fv-stack">
      {sources.length < 6 && (
        <>
          <div
            className="fv-mode-tabs"
            role="tablist"
            aria-label="Input source type"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === "link"}
              disabled={disabled}
              onClick={() => {
                setInputMode("link");
                warn("");
              }}
            >
              <Link2 />
              Link
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === "text"}
              disabled={disabled}
              onClick={() => {
                setInputMode("text");
                warn("");
                requestAnimationFrame(() => pasteAreaRef.current?.focus());
              }}
            >
              <Text />
              Paste text
            </button>
          </div>
          {inputMode === "link" ? (
            <>
              <form
                className="fv-input"
                onSubmit={(e) => {
                  e.preventDefault();
                  addLink();
                }}
              >
                <Link2 />
                <input
                  type="text"
                  ref={linkInput}
                  enterKeyHint="go"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Article, X post, PDF link, or paste text"
                  disabled={disabled}
                  aria-label="Article link or text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
                <button
                  className="fv-btn primary"
                  type={url.trim() ? "submit" : "button"}
                  onClick={url.trim() ? undefined : () => void pasteLink()}
                  disabled={disabled}
                  aria-label={
                    url.trim()
                      ? "Collect sources"
                      : "Paste from clipboard"
                  }
                >
                  {url.trim() ? <ArrowRight /> : <ClipboardPaste />}
                </button>
              </form>
              <div className="fv-options">
                <input
                  hidden
                  ref={input}
                  type="file"
                  accept="application/pdf,.pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f?.type.startsWith("image/"))
                      void run("Reading image…", async () => {
                        const url = URL.createObjectURL(f);
                        try {
                          add({
                            title: f.name,
                            pages: [
                              {
                                text: "",
                                image: await jpeg(url, 1800),
                                caption: f.name,
                              },
                            ],
                          });
                        } finally {
                          URL.revokeObjectURL(url);
                        }
                      });
                    else if (f)
                      void run("Reading PDF pages…", async () =>
                        add(await (await import("@/lib/pdf-source")).readPdf(f)),
                      );
                  }}
                />
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => input.current?.click()}
                >
                  <FileUp />
                  PDF or image
                </button>
                {!!library.length && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => show("library")}
                  >
                    <Library />
                    Saved
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="fv-paste-composer">
              <div className="fv-input fv-title-input">
                <FileText />
                <input
                  type="text"
                  maxLength={140}
                  placeholder="Title (optional — auto-detected)"
                  aria-label="Title (optional)"
                  disabled={disabled}
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                />
              </div>
              <textarea
                ref={pasteAreaRef}
                className="fv-paste-area"
                placeholder="Paste any article, essay, email, transcript, or notes to generate voice and read along…"
                aria-label="Text to read aloud"
                disabled={disabled}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={180000}
              />
              <div className="fv-between fv-paste-meta">
                <small className="tabular-nums">
                  {noteWordCount > 0
                    ? `${noteWordCount.toLocaleString()} words · ~${noteMinutes} min listen`
                    : "Paragraphs, headings & quotes supported"}
                </small>
                <div className="fv-paste-tools">
                  {notes && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setNotes("");
                        setNoteTitle("");
                      }}
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void pasteIntoNotes()}
                  >
                    <ClipboardPaste />
                    Paste
                  </button>
                </div>
              </div>
              <div className="fv-paste-actions">
                <button
                  type="button"
                  disabled={disabled || !notes.trim()}
                  className="fv-btn primary"
                  onClick={() =>
                    void importPastedText(sources.length === 0)
                  }
                >
                  {sources.length === 0 ? (
                    <>
                      <Headphones />
                      Open reader
                    </>
                  ) : (
                    <>
                      <Plus />
                      Add text source
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={disabled || !notes.trim()}
                  className="fv-btn"
                  onClick={() =>
                    void importPastedText(sources.length > 0)
                  }
                >
                  {sources.length === 0 ? (
                    <>
                      <Plus />
                      Add to sources
                    </>
                  ) : (
                    <>
                      <Headphones />
                      Open reader
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {!sources.length && (
        <small>
          {inputMode === "text"
            ? "Saved to your library with chapters, Gemini or Device voice, and live word-by-word highlights."
            : "Paste a link, switch to Paste text, or share to Folio Voice from another app."}
        </small>
      )}
    </div>
  );
  const feedback = (
    <>
      {book.notices?.map((message, i) => (
        <small key={i}>{message}</small>
      ))}
      {busy && (
        <div className="fv-status" role="status">
          <LoaderCircle className="animate-spin" />
          {busy}
        </div>
      )}
      {error && (
        <div className="fv-status fv-error" role="alert">
          {error}
        </div>
      )}
    </>
  );
  return (
    <div className="fv-width fv-main">
      <div className="fv-between fv-title">
        <h1>{sources.length ? "Your sources" : "What are you reading?"}</h1>
        {!!sources.length && (
          <button
            className="fv-btn"
            disabled={disabled}
            onClick={() => open(blank())}
          >
            <Plus /> New
          </button>
        )}
      </div>
      {storageWarning && (
        <p role="alert">
          Browser storage unavailable. Download your work before leaving.
        </p>
      )}
      <div className="fv-grid" ref={result}>
        <section className="fv-panel fv-stack">
          {primary && (
            <>
              <div className="fv-label">
                {primary.url ? "Original article" : "Pasted text"}
              </div>
              <h2>{primary.title}</h2>
              <button
                className="fv-btn primary"
                disabled={disabled}
                onClick={() => onSelectArticle?.(primary.articleId!)}
              >
                <Headphones />
                Open reader
              </button>
            </>
          )}
          {!!photos.length && (
            <div>
              <div className="fv-between">
                <small>
                  {photos.length} {photos.length === 1 ? "image" : "images"} ·
                  Tap to view or save
                </small>
              </div>
              <div className="fv-gallery fv-strip">
                {photos.map(([url, ref]) => (
                  <button
                    key={ref.source + "-" + ref.page}
                    onClick={() => show({ ...ref, text: "" })}
                  >
                    <img
                      src={url}
                      loading="lazy"
                      alt={
                        sources[ref.source - 1].pages[ref.page - 1].caption ||
                        "Source image " + ref.page
                      }
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
          {!!sources.length && (
            <>
              <div className="fv-stack fv-export">
                <div className="fv-between">
                  <b>Save or share</b>
                </div>
                {!share ? (
                  <button
                    className={"fv-btn" + (primary ? "" : " primary")}
                    disabled={disabled}
                    onClick={pack}
                  >
                    <FileDown />
                    Make one PDF
                  </button>
                ) : (
                  <div className="fv-options">
                    {canShare && (
                      <button
                        className="primary"
                        onClick={() =>
                          void navigator
                            .share({ files: [share] })
                            .catch((e) => {
                              if (e.name !== "AbortError")
                                warn(
                                  "Couldn’t share. Download the PDF instead.",
                                );
                            })
                        }
                      >
                        <Share2 />
                        Share PDF
                      </button>
                    )}
                    <button onClick={() => download(share)}>
                      <FileDown />
                      Download · {(share.size / 1048576).toFixed(1)} MB
                    </button>
                  </div>
                )}
                <small>
                  Includes text, images, links and papers.{" "}
                  {share && !canShare
                    ? "Open the downloaded file in your preferred app."
                    : "Share with NotebookLM or your favorite AI app."}
                </small>
                <div className="fv-options">
                  {!!sourceLinks(sources).length && (
                    <button disabled={disabled} onClick={() => copy(true)}>
                      <Link2 />
                      Copy links
                    </button>
                  )}
                  <button disabled={disabled} onClick={() => copy(false)}>
                    <Text />
                    Copy text
                  </button>
                </div>
                {copied && <small role="status">{copied}</small>}
              </div>
            </>
          )}
          {feedback}
          {!sources.length &&
            (ready ? (
              controls
            ) : (
              <div role="status" className="fv-status">
                <LoaderCircle className="animate-spin" />
                Opening your library…
              </div>
            ))}
          <small className="fv-free">
            <Check />
            No Gemini requests for import or export
          </small>
        </section>
        {sources.length ? (
          <section className="fv-panel fv-stack">
            <div className="fv-between">
              <h2>Sources</h2>
              <small>{sources.length} / 6</small>
            </div>
            {sources.map((s, i) => {
              const count = figures([s]).size;
              return (
                <div className="fv-row fv-item" key={i}>
                  {s.url ? <Globe /> : <FileText />}
                  <button
                    className="fv-name"
                    onClick={() => show({ source: i + 1, page: 1, text: "" })}
                  >
                    <b>{s.title}</b>
                    <small>
                      {words(
                        s.pages.map((p) => p.text).join(" "),
                      ).toLocaleString()}{" "}
                      words
                      {isPdf(s)
                        ? " · " + s.pages.length + " pages"
                        : count > 0
                          ? " · " +
                            count +
                            " " +
                            (count === 1 ? "image" : "images")
                          : ""}
                    </small>
                  </button>
                  {isPdf(s) && (s.file || s.pdfUrl) && (
                    <button
                      disabled={disabled}
                      aria-label="Download original PDF"
                      onClick={() =>
                        void run("Getting original PDF…", async () => {
                          const { originalPdf } = await import(
                            "@/lib/source-export"
                          );
                          download(await originalPdf(s));
                        })
                      }
                    >
                      <FileDown />
                    </button>
                  )}
                  {s.articleId && (
                    <button
                      disabled={disabled}
                      title="Open reader"
                      aria-label={"Read " + s.title}
                      onClick={() => onSelectArticle?.(s.articleId!)}
                    >
                      <BookOpen />
                    </button>
                  )}
                  <button
                    disabled={disabled}
                    aria-label="Remove source"
                    onClick={() =>
                      revise({ sources: sources.filter((_, j) => j !== i) })
                    }
                  >
                    <X />
                  </button>
                </div>
              );
            })}

            {sources.length < 6 && (
              <button
                disabled={disabled}
                className="fv-btn"
                onClick={() => setMore(!more)}
              >
                {more ? <X /> : <Plus />}
                {more ? "Close" : "Add another source"}
              </button>
            )}
            {more && controls}
          </section>
        ) : lastRead ? (
          <section className="fv-sample fv-resume">
            <StudioCover />
            <div className="fv-sample-body">
              <div className="fv-label">Continue listening</div>
              <h2>{lastRead.title}</h2>
              <small>
                {lastRead.domain} · Chapter{" "}
                {(lastRead.activeSectionIndex || 0) + 1} of{" "}
                {lastRead.sectionCount}
              </small>
              <button
                className="fv-btn primary"
                disabled={disabled}
                onClick={() => onSelectArticle?.(lastRead.id)}
              >
                <Headphones />
                Resume reading
                <ChevronRight />
              </button>
            </div>
          </section>
        ) : (
          <Cover />
        )}
      </div>
      {(recent.length > 0 ||
        library.some((a) => sources.length || a.id !== lastRead?.id)) && (
        <section className="fv-recent">
          <h2>Recent reads</h2>
          {recent.map((b) => (
            <div className="fv-item fv-row" key={b.id}>
              <Headphones />
              <button
                disabled={disabled}
                className="fv-name"
                onClick={() =>
                  void run("Opening…", async () =>
                    open((await get<Notebook>(prefix + b.id)) || blank()),
                  )
                }
              >
                <b>{b.title}</b>
                <small>{b.status} · This device</small>
              </button>
              <button
                aria-label="Remove collection"
                disabled={disabled}
                onClick={() => {
                  if (confirm("Remove this saved collection from this device?"))
                    void run("Removing…", async () => {
                      await delMany([
                        prefix + b.id,
                        "summary:" + prefix + b.id,
                      ]);
                      saveList((list) => list.filter((x) => x.id !== b.id));
                    });
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          {library
            .filter((a) => sources.length || a.id !== lastRead?.id)
            .slice(0, 4)
            .map((a) => (
              <div key={a.id} className="fv-item fv-row">
                <BookOpen />
                <button
                  className="fv-name"
                  disabled={disabled}
                  onClick={() => onSelectArticle?.(a.id)}
                >
                  <b>{a.title}</b>
                  <small>
                    {a.domain} · {a.estimatedMinutes} min ·{" "}
                    {a.visualCount > 0
                      ? `${a.visualCount} ${a.visualCount === 1 ? "figure" : "figures"}`
                      : `${a.wordCount.toLocaleString()} words`}
                  </small>
                </button>
                <button
                  disabled={disabled || sources.length >= 6}
                  onClick={() => addLink(a.id)}
                  aria-label={"Add " + a.title}
                >
                  <Plus />
                </button>
              </div>
            ))}
        </section>
      )}
      {!!sources.length && !storageWarning && (
        <small className="fv-saved">
          <Check />
          Sources saved in this browser
        </small>
      )}
      {dialog === "library" && (
        <Sheet title="Saved articles" close={() => show(null)}>
          {library.map((a) => (
            <button
              className="fv-item fv-name"
              key={a.id}
              onClick={() => addLink(a.id)}
            >
              {a.title}
            </button>
          ))}
        </Sheet>
      )}
      {inspect && typeof dialog === "object" && dialog && (
        <Sheet title={inspect.title} close={() => show(null)}>
          {selectedPdf && (
            <div className="fv-between fv-page-nav">
              <button
                disabled={selectedPdf.page <= 1}
                onClick={() =>
                  show({ ...selectedPdf, page: selectedPdf.page - 1 })
                }
              >
                ← Previous
              </button>
              <b>
                Page {selectedPdf.page} of {inspect.pages.length}
              </b>
              <button
                disabled={selectedPdf.page >= inspect.pages.length}
                onClick={() =>
                  show({ ...selectedPdf, page: selectedPdf.page + 1 })
                }
              >
                Next →
              </button>
            </div>
          )}
          {inspect.pages.map((p, j) =>
            selectedPdf && j !== selectedPdf.page - 1 ? null : (
              <div
                className="fv-passage"
                key={j}
                ref={(el) => {
                  if (el && j === dialog.page - 1)
                    requestAnimationFrame(() => {
                      const sheet = el.closest("dialog");
                      if (sheet)
                        sheet.scrollTop = selectedPdf
                          ? 0
                          : el.offsetTop -
                            (sheet.querySelector("header")?.offsetHeight || 0);
                    });
                }}
              >
                <div className="fv-between">
                  <b>{selectedPdf ? "Original PDF" : "§" + (j + 1)}</b>
                  {(p.link || inspect.url) && (
                    <a
                      target="_blank"
                      rel="noopener noreferrer"
                      href={p.link || inspect.url}
                    >
                      {p.link ? "View post" : "Open source"} ↗
                    </a>
                  )}
                </div>
                {p.image && (
                  <img
                    loading="lazy"
                    src={p.image}
                    alt={p.caption || "Source figure"}
                  />
                )}
                {!selectedPdf && p.image && (
                  <div className="fv-between">
                    <small>{p.caption}</small>
                    <button
                      className="fv-btn"
                      disabled={disabled}
                      onClick={() =>
                        void run("Saving image…", async () => {
                          const data = await jpeg(p.image!, 2400);
                          download(
                            new File(
                              [await (await fetch(data)).blob()],
                              "Folio-" + dialog.source + "-" + (j + 1) + ".jpg",
                              { type: "image/jpeg" },
                            ),
                          );
                        })
                      }
                    >
                      <FileDown />
                      Save
                    </button>
                  </div>
                )}
                <p>{p.text}</p>
                {p.links?.map((link) => (
                  <a
                    className="fv-outgoing"
                    href={link}
                    key={link}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {new URL(link).hostname} ↗
                  </a>
                ))}
              </div>
            ),
          )}
        </Sheet>
      )}
    </div>
  );
}
