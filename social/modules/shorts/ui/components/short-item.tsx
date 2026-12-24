"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";

import { trpc } from "@/social/trpc/client";
import { useViewer } from "@/social/hooks/use-viewer";
import { UserAvatar } from "@/social/components/user-avatar";
import { isOptimizableImage } from "@/social/lib/image";
import { THUMBNAIL_FALLBACK } from "@/social/modules/videos/constants";
import { useWatchTracking } from "@/social/modules/watch-tracking/use-watch-tracking";
import {
  useYouTubePlayback,
  YOUTUBE_ORIGIN,
} from "@/social/modules/watch-tracking/use-youtube-playback";
import { getYouTubeId } from "@/social/modules/videos/ui/components/video-player";

import { VideoGetManyOutput } from "../../../videos/types";
import { ShortActions } from "./short-actions";

interface ShortItemProps {
  video: VideoGetManyOutput["items"][number];
  /** The recommendation it came from, if any. */
  recommId: string | null;
  isMuted: boolean;
  onToggleMute: () => void;
  onComment: () => void;
}

/**
 * One full-screen short. The YouTube iframe only mounts while the tile is on
 * screen — a page of ten would otherwise load ten players at once — and the
 * poster below it covers the gap until then.
 */
export const ShortItem = ({
  video,
  recommId,
  isMuted,
  onToggleMute,
  onComment,
}: ShortItemProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isActive, setIsActive] = useState(false);
  const { isLoaded, isSignedIn } = useViewer();
  const createView = trpc.videoViews.create.useMutation();
  const recordedView = useRef(false);

  const youTubeId = video.sourceUrl ? getYouTubeId(video.sourceUrl) : null;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsActive(entry.isIntersecting),
      { threshold: 0.6 }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // A short counts as viewed once the viewer actually reaches it. video_views
  // is unique per (user, video).
  useEffect(() => {
    if (!isActive || !isLoaded || !isSignedIn) return;
    if (recordedView.current) return;

    recordedView.current = true;
    createView.mutate({ videoId: video.id });
    // createView.mutate is stable; recordedView guards the call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, isLoaded, isSignedIn, video.id]);

  const trackProgress = useWatchTracking({
    videoId: video.id,
    active: isActive,
    autoPresented: true,
    recommId,
  });

  // Browsers only allow muted autoplay, so the embed always starts muted and
  // the viewer's sound choice is applied over the iframe API once the player
  // reports ready. Commands posted before then are dropped.
  const isPlayerReady = useYouTubePlayback(iframeRef, {
    enabled: isActive && !!youTubeId,
    onProgress: trackProgress,
  });

  useEffect(() => {
    if (!isPlayerReady) return;
    postPlayerCommand(iframeRef.current, isMuted ? "mute" : "unMute");
  }, [isPlayerReady, isMuted]);

  const poster = video.thumbnailUrl || THUMBNAIL_FALLBACK;

  return (
    <div
      ref={ref}
      className="relative h-[calc(100dvh-60px)] w-full snap-start overflow-hidden bg-black"
    >
      {isActive && youTubeId ? (
        <iframe
          ref={iframeRef}
          src={`${YOUTUBE_ORIGIN}/embed/${youTubeId}?autoplay=1&mute=1&loop=1&playlist=${youTubeId}&controls=0&modestbranding=1&playsinline=1&rel=0&enablejsapi=1`}
          title={video.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 size-full border-0"
        />
      ) : (
        <Image
          src={poster}
          alt={video.title}
          fill
          sizes="(max-width: 448px) 100vw, 448px"
          quality={65}
          unoptimized={!isOptimizableImage(poster)}
          className="object-cover"
        />
      )}

      {/* Top and bottom scrims keep the white UI readable over bright video. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/60 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />

      {youTubeId && (
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? "Unmute" : "Mute"}
          className="absolute right-3 top-3 z-10 flex size-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur"
        >
          {isMuted ? (
            <VolumeXIcon className="size-5" />
          ) : (
            <Volume2Icon className="size-5" />
          )}
        </button>
      )}

      <ShortActions
        videoId={video.id}
        likeCount={video.likeCount}
        isActive={isActive}
        onComment={onComment}
      />

      <div className="absolute inset-x-0 bottom-16 pr-16 pl-4 text-white">
        <div className="flex items-center gap-2">
          <UserAvatar
            size="sm"
            imageUrl={video.user.imageUrl}
            name={video.user.name}
          />
          <span className="truncate text-sm font-semibold">
            {video.user.name}
          </span>
        </div>
        <p className="mt-2 line-clamp-2 text-sm leading-snug">{video.title}</p>
        <p className="mt-1 text-xs text-white/70">
          {Intl.NumberFormat("en", { notation: "compact" }).format(
            video.viewCount
          )}{" "}
          {video.viewCount === 1 ? "view" : "views"}
        </p>
      </div>
    </div>
  );
};

const postPlayerCommand = (iframe: HTMLIFrameElement | null, func: string) => {
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: "command", func, args: [] }),
    YOUTUBE_ORIGIN
  );
};
