import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { parseHTML } from "linkedom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useAudioPlayback } from "../src/hooks/useAudioPlayback";
import { deviceTimings } from "../src/lib/device-voice";
import { DEFAULT_TTS_MODEL, DEFAULT_VOICE } from "../src/lib/voices";
import type { ExtractedArticle, SectionAudioData } from "../src/types/article";

const blocks = Array.from({ length: 9 }, (_, index) => ({
  id: "block-" + index,
  index,
  sectionIndex: index,
  type: "paragraph" as const,
  text: "Chapter " + (index + 1),
}));
const article: ExtractedArticle = {
  id: "test",
  title: "Test",
  url: "",
  domain: "",
  extractedAt: "",
  wordCount: 18,
  estimatedMinutes: 1,
  visuals: [],
  blocks,
  sections: blocks.map(({ index, id, text }) => ({
    index,
    title: text,
    blockIds: [id],
    text,
    charCount: text.length,
    startBlockIndex: index,
    endBlockIndex: index,
  })),
};

function recording(index: number): SectionAudioData {
  return {
    ...deviceTimings(article, index),
    voice: DEFAULT_VOICE,
    model: DEFAULT_TTS_MODEL,
    audioUrl: "/" + index + ".m4a",
  };
}

async function reader(t: TestContext, cached: number[] = []) {
  const { window, document } = parseHTML("<html><body></body></html>");
  const requests: number[] = [];
  const pending = new Map<number, (response: Response) => void>();
  const errors: string[] = [];
  const played: string[] = [];
  const initialSectionAudio = Object.fromEntries(
    cached.map((i) => [i, recording(i)]),
  );
  Object.assign(globalThis, {
    window,
    document,
    IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  t.mock.method(globalThis, "fetch", (url: string, init?: RequestInit) => {
    if (init?.method !== "POST")
      return Promise.resolve(Response.json({ cached: {} }));
    assert.equal(url, "/api/articles/test/audio");
    const { sectionIndex } = JSON.parse(String(init.body));
    requests.push(sectionIndex);
    return new Promise<Response>((resolve) =>
      pending.set(sectionIndex, resolve),
    );
  });

  let player: ReturnType<typeof useAudioPlayback>;
  const media = {
    src: "",
    currentTime: 0,
    duration: 1,
    load() {
      this.currentTime = 0;
    },
    pause() {},
    async play() {
      played.push(this.src);
      player.handleAudioPlaying();
    },
  };
  const onStatusMessage = () => {};
  function Reader({ voice }: { voice: string }) {
    player = useAudioPlayback({
      article,
      initialSectionAudio,
      voice,
      model: DEFAULT_TTS_MODEL,
      style: "editorial",
      playbackRate: 1,
      enableWordAlignment: true,
      onRefreshLibrary() {},
      onStatusMessage,
      onError(error) {
        if (error) errors.push(error);
      },
    });
    player.audioRef.current = media as unknown as HTMLAudioElement;
    return null;
  }
  const root = createRoot(document.body);
  const render = (voice: string) =>
    act(async () => {
      root.render(createElement(Reader, { voice }));
    });
  t.after(async () => {
    await act(async () => root.unmount());
  });
  await render(DEFAULT_VOICE);
  return {
    get player() {
      return player;
    },
    played,
    requests,
    errors,
    render,
    toggle: () =>
      act(async () => {
        void player.handleTogglePlay();
      }),
    ready: () => act(async () => player.handleAudioLoadedMetadata()),
    async end() {
      media.currentTime = media.duration;
      await act(async () => player.handleAudioPause());
      await act(async () => player.handleAudioEnded());
    },
    finish: (index: number, error?: string) =>
      act(async () => {
        const resolve = pending.get(index);
        assert.ok(resolve, "Missing synthesis request for section " + index);
        pending.delete(index);
        resolve(
          error
            ? Response.json({ error }, { status: 429 })
            : Response.json({ audio: recording(index) }),
        );
      }),
  };
}

test("one Play runs nine chapters, requesting only the next missing recording", async (t) => {
  const r = await reader(t, [3, 6]);
  assert.deepEqual(r.requests, []);
  await r.toggle();
  await r.finish(0);
  assert.deepEqual(r.requests, [0]);
  const expected = [0];
  for (let i = 0; i < 9; i++) {
    await r.ready();
    assert.equal(r.player.activeSectionIndex, i);
    assert.equal(r.played[i], recording(i).audioUrl);
    const next = i + 1;
    if (next < 9 && ![3, 6].includes(next)) {
      expected.push(next);
      await r.finish(next);
    }
    assert.deepEqual(r.requests, expected);
    assert.equal(r.player.activeBlockId, blocks[i].id);
    await r.end();
  }
  assert.equal(r.player.isPlaying, false);
  assert.equal(r.played.length, 9);
  assert.deepEqual(r.errors, []);
});

test("pause works during lookahead and a slow chapter resumes without a second POST", async (t) => {
  const r = await reader(t, [0]);
  await r.toggle();
  await r.ready();
  await r.toggle();
  assert.equal(r.player.isPlaying, false);
  await r.toggle();
  await r.end();
  assert.equal(r.player.isGeneratingCurrent, true);
  assert.equal(r.player.displayTime, 0);
  assert.deepEqual(r.requests, [1]);
  await r.finish(1);
  await r.ready();
  assert.equal(r.played.at(-1), "/1.m4a");
  assert.deepEqual(r.requests, [1, 2]);
});

test("skipping to a pending chapter joins it and skipping back cancels autoplay", async (t) => {
  const r = await reader(t, [0]);
  await r.toggle();
  await r.ready();
  await act(async () => r.player.handleNextSection());
  assert.equal(r.player.activeSectionIndex, 1);
  await act(async () => r.player.handlePrevSection());
  await r.finish(1);
  await r.ready();
  assert.deepEqual(r.requests, [1]);
  assert.equal(r.player.activeSectionIndex, 0);
  assert.equal(r.played.at(-1), "/0.m4a");
});

test("changing narrator discards stale synthesis at a chapter boundary", async (t) => {
  const r = await reader(t, [0]);
  await r.toggle();
  await r.ready();
  await r.end();
  await r.render("Kore");
  await r.finish(1);
  await r.ready();
  assert.deepEqual(r.played, ["/0.m4a"]);
  assert.equal(r.player.currentSectionAudio, null);
});

test("failed lookahead stays quiet until the chapter is needed and can be retried", async (t) => {
  const r = await reader(t, [0]);
  await r.toggle();
  await r.ready();
  await r.finish(1, "Quota reached");
  assert.deepEqual(r.errors, []);
  assert.equal(r.player.isPlaying, true);
  await r.end();
  await r.finish(1, "Quota reached");
  assert.deepEqual(r.errors, ["Quota reached"]);
  assert.equal(r.player.isGeneratingCurrent, false);
  await r.toggle();
  await r.finish(1);
  await r.ready();
  assert.equal(r.played.at(-1), "/1.m4a");
});
