"use client";

import { Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { trpc } from "@/social/trpc/client";
import { HOME_FEED_LIMIT } from "@/social/constants";
import { InfiniteScroll } from "@/social/components/infinite-scroll";
import { rememberRecommendation } from "@/social/modules/watch-tracking/recommended";
import {
  VideoGridCard,
  VideoGridCardSkeleton,
} from "@/social/modules/videos/ui/components/video-grid-card";

interface HomeVideosSectionProps {
  categoryId?: string;
}

export const HomeVideosSection = ({ categoryId }: HomeVideosSectionProps) => {
  return (
    // ErrorBoundary outside Suspense so it can catch errors thrown by the
    // suspending component — see the note in video-section.tsx.
    //
    // `key` on the Suspense boundary, not the inner component: changing
    // category must remount and re-suspend, otherwise the old list stays on
    // screen while the new query resolves.
    <ErrorBoundary
      fallback={
        <p className="px-4 py-8 text-sm text-muted-foreground">
          Something went wrong loading videos.
        </p>
      }
    >
      <Suspense key={categoryId} fallback={<HomeVideosSectionSkeleton />}>
        <HomeVideosSectionSuspense categoryId={categoryId} />
      </Suspense>
    </ErrorBoundary>
  );
};

const HomeVideosSectionSkeleton = () => {
  return (
    <div className="flex flex-col gap-6 px-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <VideoGridCardSkeleton key={i} />
      ))}
    </div>
  );
};

const HomeVideosSectionSuspense = ({ categoryId }: HomeVideosSectionProps) => {
  const [videos, query] = trpc.home.getFeed.useSuspenseInfiniteQuery(
    { categoryId, limit: HOME_FEED_LIMIT },
    {
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      // Every fetch is a new selection. Without this, coming back from a
      // video would swap the list under the viewer.
      staleTime: Infinity,
    }
  );

  // A new list, started when the old one expired, can repeat a video
  const items = [
    ...new Map(
      videos.pages.flatMap((page) =>
        page.items.map((video) => [video.id, { video, recommId: page.recommId }] as const)
      )
    ).values(),
  ];

  if (items.length === 0) {
    return (
      <p className="px-4 py-12 text-center text-sm text-muted-foreground">
        No videos here yet.
      </p>
    );
  }

  return (
    <div>
      {/* Single column: the shell is max-w-md, so a grid has nowhere to go. */}
      <div className="flex flex-col gap-6 px-4">
        {items.map(({ video, recommId }) => (
          <div
            key={video.id}
            onClickCapture={() => rememberRecommendation(video.id, recommId)}
          >
            <VideoGridCard data={video} />
          </div>
        ))}
      </div>
      <InfiniteScroll
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        fetchNextPage={query.fetchNextPage}
      />
    </div>
  );
};
