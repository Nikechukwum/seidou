import type { WatchReport } from "@/social/lib/recombee/watch";

/**
 * Tells the server what a viewer did with a video. keepalive lets it finish
 * even if the page is closing. Failures are ignored, and the server ignores
 * signed-out viewers.
 */
export const sendReport = (report: WatchReport) => {
  fetch("/api/social/watch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report),
    keepalive: true,
  }).catch(() => {});
};
