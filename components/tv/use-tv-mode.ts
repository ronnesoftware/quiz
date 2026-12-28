"use client";

import { useEffect, useRef, useState } from "react";

export function useTvMode() {
  const [tvMode, setTvMode] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const nativeFullscreen = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(orientation: portrait)");
    const sync = () => setPortrait(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    function onFullscreenChange() {
      if (nativeFullscreen.current && !fullscreenElement()) {
        nativeFullscreen.current = false;
        setTvMode(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        nativeFullscreen.current = false;
        setTvMode(false);
        void exitDocumentFullscreen();
      }
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  async function enterTvMode() {
    setTvMode(true);
    const node = rootRef.current ?? document.documentElement;
    try {
      await requestNodeFullscreen(node);
    } catch {
      try {
        await requestNodeFullscreen(document.documentElement);
      } catch {
        // iOS Safari often blocks element fullscreen; CSS TV mode still applies.
      }
    }
    nativeFullscreen.current = Boolean(fullscreenElement());
    try {
      await (
        window.screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> }
      ).lock?.("landscape");
    } catch {
      // Orientation lock is unavailable on many phones, including iOS Safari.
    }
  }

  async function exitTvMode() {
    setTvMode(false);
    nativeFullscreen.current = false;
    try {
      await exitDocumentFullscreen();
    } catch {
      // Already left fullscreen, or the browser never entered it.
    }
    try {
      (window.screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.();
    } catch {
      // Ignore unlock failures on browsers without orientation lock.
    }
  }

  return { tvMode, portrait, rootRef, enterTvMode, exitTvMode };
}

function fullscreenElement() {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

async function requestNodeFullscreen(node: HTMLElement) {
  const el = node as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  if (el.requestFullscreen) {
    await el.requestFullscreen();
    return;
  }
  if (el.webkitRequestFullscreen) {
    await el.webkitRequestFullscreen();
  }
}

async function exitDocumentFullscreen() {
  const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
  if (!fullscreenElement()) {
    return;
  }
  if (document.exitFullscreen) {
    await document.exitFullscreen();
    return;
  }
  await doc.webkitExitFullscreen?.();
}
