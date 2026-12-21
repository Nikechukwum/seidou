import { socialUrl } from "@/social/constants";
import { toast } from "@/social/lib/toast";
import { sendReport } from "@/social/modules/watch-tracking/report";

/**
 * Opens the phone's share sheet where there is one, and copies the link
 * otherwise. Returns false if the viewer cancelled.
 */
export const shareVideo = async (videoId: string): Promise<boolean> => {
  const url = socialUrl(`/videos/${videoId}`);
  let shared = false;

  if (navigator.share) {
    try {
      await navigator.share({ url });
      shared = true;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return false;
      // Unavailable after all: copy instead
    }
  }

  if (!shared) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
      return false;
    }
  }

  sendReport({ type: "share", videoId });
  return true;
};
