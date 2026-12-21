"use client";

import { useCallback, useEffect, useRef } from "react";

import type { WatchReport } from "@/social/lib/recombee/watch";
import { useViewer } from "@/social/hooks/use-viewer";

import { getRecommendation } from "./recommended";
import { WatchMeter, type PlaybackSample } from "./watch-meter";

const REPORT_EVERY_MS = 15_000;

/** keepalive lets the request finish even if the page is closing. Failures are ignored. */
const send = (report: WatchReport) => {
  fetch("/api/social/watch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report),
    keepalive: true,
  }).catch(() => {});
};

interface Viewing {
  viewId: string;
  meter: WatchMeter;
  sentAt: number;
  sentSeconds: number;
  report: () => void;
}

interface UseWatchTrackingProps {
  videoId: string;
  /** False while the video is not the one on screen (a Short scrolled away). */
  active?: boolean;
  /** Shown by a swiping feed rather than opened by the viewer. */
  autoPresented?: boolean;
}

/**
 * Reports how long a signed-in viewer watches a video, and how much of it.
 * Returns the handler for the player's `onProgress`.
 *
 * Reports go out every 15 seconds of playback, and when it pauses, the page
 * is hidden, or the viewer moves on. Nothing here re-renders the page.
 */
export const useWatchTracking = ({
  videoId,
  active = true,
  autoPresented = false,
}: UseWatchTrackingProps) => {
  const { isSignedIn } = useViewer();
  const viewing = useRef<Viewing | null>(null);
  const openedVideo = useRef<string | null>(null);
  const signedIn = useRef(isSignedIn);

  useEffect(() => {
    signedIn.current = isSignedIn;
    if (!isSignedIn || !active || autoPresented || openedVideo.current === videoId) return;
    openedVideo.current = videoId;
    send({ type: "open", videoId, recommId: getRecommendation(videoId) });
  }, [isSignedIn, active, autoPresented, videoId]);

  useEffect(() => {
    if (!active) return;

    const current: Viewing = {
      viewId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
      meter: new WatchMeter(),
      sentAt: performance.now(),
      sentSeconds: 0,
      report: () => {
        const { meter } = current;
        const seconds = Math.round(meter.seconds * 10) / 10;
        if (!signedIn.current || seconds <= current.sentSeconds || meter.portion === 0) return;
        current.sentSeconds = seconds;
        current.sentAt = performance.now();
        send({
          type: "watch",
          videoId,
          viewId: current.viewId,
          portion: Math.round(meter.portion * 1000) / 1000,
          seconds,
          autoPresented,
          recommId: autoPresented ? undefined : getRecommendation(videoId),
        });
      },
    };
    viewing.current = current;

    const onHide = () => {
      if (document.visibilityState === "visible") return;
      current.meter.break();
      current.report();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", current.report);

    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", current.report);
      current.report();
      viewing.current = null;
    };
  }, [videoId, active, autoPresented]);

  return useCallback((sample: PlaybackSample) => {
    const current = viewing.current;
    // Playing in the background is not watching
    if (!current || document.visibilityState !== "visible") return;
    const now = performance.now();
    current.meter.add(sample, now);
    if (!sample.playing || now - current.sentAt >= REPORT_EVERY_MS) current.report();
  }, []);
};
