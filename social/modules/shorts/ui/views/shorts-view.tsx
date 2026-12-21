"use client";

import { useEffect, useState } from "react";

import { ResponsiveModal } from "@/social/components/responsive-modal";
import { CommentsSection } from "@/social/modules/videos/ui/sections/comments-section";

import { ShortsTopBar } from "../components/shorts-top-bar";
import { ShortsFeedSection } from "../sections/shorts-feed-section";

/**
 * /shorts: a vertical, full-screen player. Seidou scrolls inside #main, so the
 * snap type is applied there while the page is open and restored on leave.
 */
export const ShortsView = () => {
  // The id stays after closing, so the sheet keeps its content as it slides away
  const [commentsVideoId, setCommentsVideoId] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);

  useEffect(() => {
    const main = document.querySelector("#main") as HTMLElement | null;
    if (!main) return;

    const previous = main.style.scrollSnapType;
    const previousScrollbar = main.style.scrollbarWidth;
    const hadNoScrollbar = main.classList.contains("no-scrollbar");
    main.style.scrollSnapType = "y mandatory";
    // The scrollbar shows as a white strip beside the black player
    main.style.scrollbarWidth = "none";
    main.classList.add("no-scrollbar");

    return () => {
      main.style.scrollSnapType = previous;
      main.style.scrollbarWidth = previousScrollbar;
      if (!hadNoScrollbar) main.classList.remove("no-scrollbar");
    };
  }, []);

  return (
    <div className="min-h-lvh bg-black">
      <ShortsTopBar />
      <ShortsFeedSection
        onComment={(videoId) => {
          setCommentsVideoId(videoId);
          setCommentsOpen(true);
        }}
      />

      <ResponsiveModal title="Comments" open={commentsOpen} onOpenChange={setCommentsOpen}>
        {/* The drawer blocks touch scrolling, so a long thread scrolls in here */}
        <div className="max-h-[60dvh] touch-pan-y overflow-y-auto overscroll-contain">
          {commentsVideoId && (
            <CommentsSection key={commentsVideoId} videoId={commentsVideoId} alwaysOpen />
          )}
        </div>
      </ResponsiveModal>
    </div>
  );
};
