"use client";

import { useRef } from "react";
import MuxPlayer from "@mux/mux-player-react";

import {
  useYouTubePlayback,
  YOUTUBE_ORIGIN,
} from "@/social/modules/watch-tracking/use-youtube-playback";
import type { PlaybackSample } from "@/social/modules/watch-tracking/watch-meter";

import { THUMBNAIL_FALLBACK } from "../../constants";

interface VideoPlayerProps {
  playbackId?: string | null;
  /** Imported videos play from here instead of Mux — see getYouTubeId. */
  sourceUrl?: string | null;
  thumbnailUrl?: string | null;
  autoPlay?: boolean;
  onPlay?: () => void;
  // Playback-state events for the watch-time reward (use-watch-reward.ts).
  // `playing` fires once frames actually render, unlike `play`.
  onPlaying?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onWaiting?: () => void;
  onSeeking?: () => void;
  /** Position several times a second, from every kind of player (use-watch-tracking.ts). */
  onProgress?: (sample: PlaybackSample) => void;
}

/**
 * The import JSON's video_url may be a YouTube link in any of its shapes
 * (watch?v=, youtu.be/, /shorts/, /embed/) or a direct file. Returns the
 * YouTube video id, or null for anything else.
 */
export const getYouTubeId = (url: string): string | null => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^(www\.|m\.)/, "");
  const idPattern = /^[\w-]{11}$/;

  if (host === "youtu.be") {
    const id = parsed.pathname.slice(1).split("/")[0];
    return idPattern.test(id) ? id : null;
  }

  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const fromQuery = parsed.searchParams.get("v");
    if (fromQuery && idPattern.test(fromQuery)) return fromQuery;

    const [, section, id] = parsed.pathname.split("/");
    if (["embed", "shorts", "live"].includes(section) && idPattern.test(id ?? "")) {
      return id;
    }
  }

  return null;
};

/**
 * An X (Twitter) post link — x.com/<user>/status/<id> or /i/status/<id>.
 * Returns the post id, or null for anything else. The page is not a video
 * file, so the player streams the post's MP4 through /api/social/videos/x.
 */
export const getXPostId = (url: string): string | null => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^(www\.|mobile\.)/, "");
  if (host !== "x.com" && host !== "twitter.com") return null;

  const match = parsed.pathname.match(/^\/[^/]+\/status(?:es)?\/(\d+)/);
  return match ? match[1] : null;
};

export const VideoPlayerSkeleton = () => {
  return <div className="aspect-video bg-black" />;
};

const YouTubePlayer = ({
  youTubeId,
  autoPlay,
  onProgress,
}: { youTubeId: string } & Pick<VideoPlayerProps, "autoPlay" | "onProgress">) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  useYouTubePlayback(iframeRef, { enabled: !!onProgress, onProgress });

  return (
    <iframe
      ref={iframeRef}
      src={`${YOUTUBE_ORIGIN}/embed/${youTubeId}?rel=0&playsinline=1&enablejsapi=1${autoPlay ? "&autoplay=1" : ""}`}
      title="Video player"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowFullScreen
      className="w-full h-full border-0"
    />
  );
};

export const VideoPlayer = ({
  playbackId,
  sourceUrl,
  thumbnailUrl,
  autoPlay,
  onPlay,
  onPlaying,
  onPause,
  onEnded,
  onWaiting,
  onSeeking,
  onProgress,
}: VideoPlayerProps) => {
  const reportProgress = (event: { currentTarget: EventTarget | null }) => {
    const media = event.currentTarget as HTMLMediaElement | null;
    if (!media) return;
    onProgress?.({
      position: media.currentTime,
      duration: media.duration || 0,
      playing: !media.paused && !media.ended,
    });
  };

  if (sourceUrl) {
    const youTubeId = getYouTubeId(sourceUrl);

    // Only onProgress works here. The other events stay off on purpose: they
    // drive the watch reward, which is for Mux videos only.
    if (youTubeId) {
      return (
        <YouTubePlayer
          key={youTubeId}
          youTubeId={youTubeId}
          autoPlay={autoPlay}
          onProgress={onProgress}
        />
      );
    }

    // An X post plays just its video, proxied — see that route for why.
    const xPostId = getXPostId(sourceUrl);

    return (
      <video
        src={xPostId ? `/api/social/videos/x/${xPostId}` : sourceUrl}
        poster={thumbnailUrl || THUMBNAIL_FALLBACK}
        controls
        playsInline
        autoPlay={autoPlay}
        preload="metadata"
        className="w-full h-full object-contain"
        onPlay={onPlay}
        onPlaying={onPlaying}
        onPause={(event) => {
          reportProgress(event);
          onPause?.();
        }}
        onEnded={onEnded}
        onWaiting={onWaiting}
        onSeeking={onSeeking}
        onTimeUpdate={reportProgress}
      />
    );
  }

  return (
    <MuxPlayer
      playbackId={playbackId || ""}
      poster={thumbnailUrl || THUMBNAIL_FALLBACK}
      playerInitTime={0}
      autoPlay={autoPlay}
      thumbnailTime={0}
      className="w-full h-full object-contain"
      accentColor="#202020"
      onPlay={onPlay}
      onPlaying={onPlaying}
      onPause={(event) => {
        reportProgress(event);
        onPause?.();
      }}
      onEnded={onEnded}
      onWaiting={onWaiting}
      onSeeking={onSeeking}
      onTimeUpdate={reportProgress}
    />
  );
};
