import "server-only";
import { and, eq } from "drizzle-orm";
import { errors, requests } from "recombee-api-client";

import { db } from "@/social/db";
import { videoReactions, videos } from "@/social/db/schema";

import { getRecombeeClient, sendRecombee } from "./client";

/**
 * What a user does to a video, as Recombee understands it:
 *
 *   like / dislike                   Rating 1 / -1
 *   comment, share, save, subscribe  Bookmark, with the action attached
 *
 * Recombee has no type of its own for the second group. Watching is in
 * watch.ts. Nothing here throws: run it in after(), once the action is saved.
 */

export type EngagementAction = "comment" | "share" | "save" | "subscribe";

/** Private videos are not in Recombee, and an interaction would create them there. */
export async function isPublicVideo(videoId: string): Promise<boolean> {
  const [video] = await db
    .select({ id: videos.id })
    .from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.visibility, "public")))
    .limit(1);
  return !!video;
}

/** Sends the viewer's like or dislike as it stands in our database, or takes it back. */
export async function syncReaction(userId: string, videoId: string): Promise<void> {
  if (!getRecombeeClient()) return;
  try {
    const [[reaction], isPublic] = await Promise.all([
      db
        .select({ type: videoReactions.type })
        .from(videoReactions)
        .where(and(eq(videoReactions.userId, userId), eq(videoReactions.videoId, videoId)))
        .limit(1),
      isPublicVideo(videoId),
    ]);
    if (!isPublic) return;

    // Ratings add up, so the old one goes first. 404: there was none.
    await sendRecombee(new requests.DeleteRating(userId, videoId)).catch((err) => {
      if (!(err instanceof errors.ResponseError && err.statusCode === 404)) throw err;
    });
    if (!reaction) return;
    await sendRecombee(
      new requests.AddRating(userId, videoId, reaction.type === "like" ? 1 : -1, { cascadeCreate: true })
    );
  } catch (err) {
    console.error("[recombee] reaction failed:", err instanceof Error ? err.message : err);
  }
}

export async function sendEngagement(
  userId: string,
  videoId: string,
  action: EngagementAction
): Promise<void> {
  if (!getRecombeeClient()) return;
  try {
    if (!(await isPublicVideo(videoId))) return;
    await sendRecombee(
      new requests.AddBookmark(userId, videoId, { cascadeCreate: true, additionalData: { action } })
    );
  } catch (err) {
    console.error(`[recombee] ${action} failed:`, err instanceof Error ? err.message : err);
  }
}
