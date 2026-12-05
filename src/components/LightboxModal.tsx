"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ArticleVisual } from "@/types/article";
import { downloadMediaFile } from "@/lib/download";

interface LightboxModalProps {
  visuals: ArticleVisual[];
  activeIndex: number | null;
  onClose: () => void;
  onNavigate: (newIndex: number) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

function clampScale(s: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(s.toFixed(2))));
}

function touchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export function LightboxModal({
  visuals,
  activeIndex,
  onClose,
  onNavigate,
}: LightboxModalProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const touchStartX = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const isMousePanningRef = useRef(false);

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const zoomBy = useCallback((delta: number) => {
    setScale((prev) => {
      const next = clampScale(prev + delta);
      if (next <= 1.01) {
        setOffset({ x: 0, y: 0 });
        return 1;
      }
      return next;
    });
  }, []);

  const toggleDoubleTapZoom = useCallback(() => {
    setScale((prev) => {
      if (prev > 1.15) {
        setOffset({ x: 0, y: 0 });
        return 1;
      }
      return 2.25;
    });
  }, []);

  // Reset zoom whenever switching figures or closing
  useEffect(() => {
    resetZoom();
  }, [activeIndex, resetZoom]);

  useEffect(() => {
    if (activeIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && activeIndex > 0) {
        onNavigate(activeIndex - 1);
      } else if (e.key === "ArrowRight" && activeIndex < visuals.length - 1) {
        onNavigate(activeIndex + 1);
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomBy(0.5);
      } else if (e.key === "-") {
        e.preventDefault();
        zoomBy(-0.5);
      } else if (e.key === "0") {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [activeIndex, visuals.length, onClose, onNavigate, zoomBy, resetZoom]);

  if (activeIndex === null || !visuals[activeIndex]) return null;
  const visual = visuals[activeIndex];

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStartRef.current = {
        dist: touchDistance(e.touches[0], e.touches[1]),
        scale,
      };
      touchStartX.current = null;
      panStartRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        toggleDoubleTapZoom();
        return;
      }
      lastTapRef.current = now;

      if (scale > 1.01) {
        panStartRef.current = {
          clientX: t.clientX,
          clientY: t.clientY,
          originX: offset.x,
          originY: offset.y,
        };
        touchStartX.current = null;
      } else {
        touchStartX.current = t.clientX;
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const dist = touchDistance(e.touches[0], e.touches[1]);
      if (pinchStartRef.current.dist > 0) {
        const nextScale = clampScale(
          (dist / pinchStartRef.current.dist) * pinchStartRef.current.scale
        );
        setScale(nextScale);
        if (nextScale <= 1.01) {
          setOffset({ x: 0, y: 0 });
        }
      }
      return;
    }

    if (e.touches.length === 1 && panStartRef.current && scale > 1.01) {
      const t = e.touches[0];
      setOffset({
        x: panStartRef.current.originX + (t.clientX - panStartRef.current.clientX),
        y: panStartRef.current.originY + (t.clientY - panStartRef.current.clientY),
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchStartRef.current && e.touches.length < 2) {
      pinchStartRef.current = null;
    }
    if (panStartRef.current && e.touches.length === 0) {
      panStartRef.current = null;
    }
    if (touchStartX.current !== null && scale <= 1.01) {
      const dx =
        (e.changedTouches[0]?.clientX ?? touchStartX.current) -
        touchStartX.current;
      touchStartX.current = null;
      if (Math.abs(dx) < 48) return;
      if (dx < 0 && activeIndex < visuals.length - 1) {
        onNavigate(activeIndex + 1);
      } else if (dx > 0 && activeIndex > 0) {
        onNavigate(activeIndex - 1);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 0.25 : -0.25);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale <= 1.01) return;
    e.preventDefault();
    isMousePanningRef.current = true;
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isMousePanningRef.current || !panStartRef.current) return;
    setOffset({
      x: panStartRef.current.originX + (e.clientX - panStartRef.current.clientX),
      y: panStartRef.current.originY + (e.clientY - panStartRef.current.clientY),
    });
  };

  const handleMouseUp = () => {
    isMousePanningRef.current = false;
    panStartRef.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-8 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={visual.title || `Figure ${activeIndex + 1}`}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 dark:border-[var(--border-strong)] bg-[var(--surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 sm:px-5 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="shrink-0 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--accent)]">
              FIG {String(activeIndex + 1).padStart(2, "0")} /{" "}
              {String(visuals.length).padStart(2, "0")}
            </span>
            <h3 className="truncate text-sm font-medium text-[var(--ink)]">
              {visual.title || `Figure ${activeIndex + 1}`}
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Zoom Controls */}
            <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5">
              <button
                type="button"
                onClick={() => zoomBy(-0.5)}
                disabled={scale <= MIN_SCALE}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                aria-label="Zoom out"
                title="Zoom out (-)"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="px-2 font-mono text-[11px] font-medium text-[var(--ink)] hover:text-[var(--accent)] cursor-pointer"
                title="Reset zoom (0)"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomBy(0.5)}
                disabled={scale >= MAX_SCALE}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                aria-label="Zoom in"
                title="Zoom in (+)"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              {scale > 1.01 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
                  aria-label="Reset zoom"
                  title="Reset zoom"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => downloadMediaFile(visual.imageUrl, visual.filename)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Save</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
              aria-label="Close zoom modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onDoubleClick={toggleDoubleTapZoom}
          className={`relative flex flex-1 min-h-[45vh] items-center justify-center overflow-hidden bg-[#faf8f4] dark:brightness-[0.90] p-3 sm:p-6 touch-none select-none ${
            scale > 1.01 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
          }`}
        >
          {activeIndex > 0 && scale <= 1.01 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate(activeIndex - 1);
              }}
              className="absolute left-4 top-1/2 z-10 -translate-y-1/2 rounded-full border border-black/10 bg-white/95 p-2.5 text-neutral-800 shadow-lg transition hover:scale-105 cursor-pointer"
              aria-label="Previous figure"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          <img
            src={visual.imageUrl}
            alt={visual.alt || visual.title || `Figure ${activeIndex + 1}`}
            draggable={false}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition:
                isMousePanningRef.current || pinchStartRef.current
                  ? "none"
                  : "transform 140ms ease-out",
            }}
            className="max-h-[70vh] max-w-full rounded-lg object-contain shadow-sm will-change-transform"
          />

          {activeIndex < visuals.length - 1 && scale <= 1.01 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate(activeIndex + 1);
              }}
              className="absolute right-4 top-1/2 z-10 -translate-y-1/2 rounded-full border border-black/10 bg-white/95 p-2.5 text-neutral-800 shadow-lg transition hover:scale-105 cursor-pointer"
              aria-label="Next figure"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {visual.caption && (
          <div className="border-t border-[var(--border)] bg-[var(--surface)] px-5 sm:px-6 py-3.5">
            <p className="text-xs sm:text-sm leading-relaxed text-[var(--ink-muted)]">
              {visual.caption}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
