import { alignWordsToBlocks } from "./align";
import type {
  ExtractedArticle,
  SectionAudioData,
  WordTiming,
} from "@/types/article";

export function deviceTimings(
  article: ExtractedArticle,
  sectionIndex: number,
): SectionAudioData {
  const blocks = article.blocks.filter((b) => b.sectionIndex === sectionIndex);
  const duration = Math.max(
    1,
    (blocks
      .filter((b) => b.type !== "code")
      .reduce((n, b) => n + b.text.trim().split(/\s+/).length, 0) *
      60) /
      155,
  );
  return {
    sectionIndex,
    voice: "Device",
    model: "device",
    duration,
    audioUrl: "",
    ...alignWordsToBlocks(blocks, [], duration),
  };
}

// Short utterances work across mobile engines, including those that do not
// report word boundaries. Stop at paragraph boundaries to keep figures in sync.
export function phraseEnd(words: WordTiming[], start: number) {
  let end = start;
  while (
    end < words.length &&
    end - start < 28 &&
    words[end].blockId === words[start].blockId
  ) {
    const last = words[end++].word;
    if (/[.!?]$/.test(last)) break;
  }
  return end;
}

export function speakDevice(
  data: SectionAudioData,
  at: number,
  rate: () => number,
  position: (time: number) => void,
  done: () => void,
  failed: () => void,
) {
  const engine = window.speechSynthesis;
  let stopped = false;
  let timer: number | undefined;
  const words = data.wordTimings;
  let index = words.findIndex((w) => w.end > at);
  if (index < 0) index = 0;
  function next() {
    if (stopped) return;
    if (index >= words.length) {
      if (!words.length) failed();
      else done();
      return;
    }
    const end = phraseEnd(words, index);
    const group = words.slice(index, end);
    const utterance = new SpeechSynthesisUtterance(
      group.map((w) => w.word).join(" "),
    );
    utterance.rate = rate();
    const offsets = Array.from(
      utterance.text.matchAll(/\S+/g),
      (m) => m.index!,
    );
    utterance.onstart = () => {
      if (stopped) return;
      position(group[0].start);
      let i = 0;
      timer = window.setInterval(
        () => {
          if (!stopped && ++i < group.length) position(group[i].start);
        },
        60000 / 155 / utterance.rate,
      );
    };
    utterance.onboundary = (e) => {
      if (stopped || e.name !== "word") return;
      window.clearInterval(timer);
      const i = offsets.findLastIndex((n) => n <= e.charIndex);
      if (i >= 0) position(group[i].start);
    };
    utterance.onerror = () => {
      window.clearInterval(timer);
      if (!stopped) failed();
    };
    utterance.onend = () => {
      window.clearInterval(timer);
      if (!stopped) {
        index = end;
        next();
      }
    };
    engine.speak(utterance);
  }
  next();
  return () => {
    stopped = true;
    window.clearInterval(timer);
    engine.cancel();
  };
}
