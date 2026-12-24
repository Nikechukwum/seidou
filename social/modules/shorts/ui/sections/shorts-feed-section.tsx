"use client";

import { Suspense, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { trpc } from "@/social/trpc/client";
import { SHORTS_FEED_LIMIT } from "@/social/constants";
import { InfiniteScroll } from "@/social/components/infinite-scroll";

import { ShortItem } from "../components/short-item";

interface ShortsFeedSectionProps {
  onComment: (videoId: string) => void;
}

export const ShortsFeedSection = ({ onComment }: ShortsFeedSectionProps) => {
  return (
    <ErrorBoundary
      fallback={
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          Something went wrong loading shorts.
        </p>
      }
    >
      <Suspense fallback={<div className="h-[calc(100dvh-60px)] bg-black" />}>
        <ShortsFeedSectionSuspense onComment={onComment} />
      </Suspense>
    </ErrorBoundary>
  );
};

const ShortsFeedSectionSuspense = ({ onComment }: ShortsFeedSectionProps) => {
  const [shorts, query] = trpc.feed.getForYou.useSuspenseInfiniteQuery(
    { kind: "short", limit: SHORTS_FEED_LIMIT },
    {
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      // Every fetch is a new selection, which would swap the short being watched
      staleTime: Infinity,
    }
  );

  // Shared across shorts so unmuting once carries on as the viewer scrolls.
  const [isMuted, setIsMuted] = useState(true);

  // A new list, started when the old one expired, can repeat a short
  const items = [
    ...new Map(
      shorts.pages.flatMap((page) => page.items).map((video) => [video.id, video])
    ).values(),
  ];

  if (items.length === 0) {
    return (
      <p className="px-4 py-12 text-center text-sm text-muted-foreground">
        No shorts here yet.
      </p>
    );
  }

  return (
    <div>
      {items.map((video) => (
        <ShortItem
          key={video.id}
          video={video}
          recommId={video.recommId}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted((muted) => !muted)}
          onComment={() => onComment(video.id)}
        />
      ))}
      <InfiniteScroll
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        fetchNextPage={query.fetchNextPage}
      />
    </div>
  );
};
