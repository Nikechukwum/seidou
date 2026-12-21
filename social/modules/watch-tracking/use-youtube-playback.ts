"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import type { PlaybackSample } from "./watch-meter";

export const YOUTUBE_ORIGIN = "https://www.youtube-nocookie.com";

const PLAYING = 1;
const HANDSHAKE_EVERY_MS = 250;
const MAX_HANDSHAKES = 120;

interface PlayerMessage {
  event?: string;
  info?: { currentTime?: number; duration?: number; playerState?: number } | number | null;
}

/**
 * Listens to a YouTube embed (its src needs `enablejsapi=1`) through the
 * messages the official iframe API uses, without loading that script.
 *
 * Returns true once the player accepts commands.
 */
export const useYouTubePlayback = (
  iframeRef: RefObject<HTMLIFrameElement | null>,
  { enabled, onProgress }: { enabled: boolean; onProgress?: (sample: PlaybackSample) => void }
) => {
  const [isReady, setIsReady] = useState(false);
  const onProgressRef = useRef(onProgress);
  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    if (!enabled) return;

    // Messages carry only what changed
    const sample: PlaybackSample = { position: 0, duration: 0, playing: false };

    // The player says nothing until it is told someone listens, and a message
    // sent before it has loaded is lost: repeat until it answers.
    let attempts = 0;
    const handshake = window.setInterval(() => {
      if (++attempts > MAX_HANDSHAKES) return window.clearInterval(handshake);
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
        YOUTUBE_ORIGIN
      );
    }, HANDSHAKE_EVERY_MS);

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== YOUTUBE_ORIGIN) return;
      if (event.source !== iframeRef.current?.contentWindow) return;

      let data: PlayerMessage | null;
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return; // Not a player message
      }
      if (!data?.event) return;
      window.clearInterval(handshake);
      if (data.event === "onReady") setIsReady(true);

      const { info } = data;
      if (!info || typeof info !== "object") return;
      if (typeof info.duration === "number") sample.duration = info.duration;
      if (typeof info.playerState === "number") sample.playing = info.playerState === PLAYING;
      if (typeof info.currentTime === "number") sample.position = info.currentTime;
      if (typeof info.currentTime === "number" || typeof info.playerState === "number") {
        onProgressRef.current?.({ ...sample });
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.clearInterval(handshake);
      window.removeEventListener("message", handleMessage);
      setIsReady(false);
    };
  }, [enabled, iframeRef]);

  return isReady;
};
