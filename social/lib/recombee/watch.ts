import "server-only";
import { sql } from "drizzle-orm";
import { errors, requests } from "recombee-api-client";
import { z } from "zod";

import { db } from "@/social/db";
import { videoWatches } from "@/social/db/schema";

import { getRecombeeClient, sendRecombee } from "./client";
import { isPublicVideo, sendEngagement } from "./interactions";

const target = {
  videoId: z.string().uuid(),
  /** The recommendation that led here. Recombee refuses anything but its own format. */
  recommId: z.string().regex(/^[0-9a-f]{32}$/).nullish().catch(null),
};

/** What the player reports. Totals are for this viewing so far, not since the last report. */
export const watchReportSchema = z.discriminatedUnion("type", [
  /** The watch page was opened. */
  z.object({ type: z.literal("open"), ...target }),
  /** The link was shared or copied. */
  z.object({ type: z.literal("share"), videoId: target.videoId }),
  z.object({
    type: z.literal("watch"),
    ...target,
    /** One viewing. Reports with the same id update each other. */
    viewId: z.string().min(1).max(64),
    /** Share of the video actually seen, skipped parts excluded. */
    portion: z.number().min(0).max(1),
    /** Time spent playing, loops included, pauses excluded. */
    seconds: z.number().min(0).max(24 * 60 * 60),
    /** Shown by a swiping feed rather than chosen. */
    autoPresented: z.boolean(),
  }),
]);

export type WatchReport = z.infer<typeof watchReportSchema>;

/** Records one report in our database and in Recombee. Never throws. */
export async function recordWatch(userId: string, report: WatchReport): Promise<void> {
  const { videoId } = report;
  if (report.type === "share") return sendEngagement(userId, videoId, "share");
  const recommId = report.recommId ?? undefined;

  try {
    if (!(await isPublicVideo(videoId))) return;
  } catch (err) {
    console.error("[watch] lookup failed:", err instanceof Error ? err.message : err);
    return;
  }

  if (report.type === "open") {
    await send(new requests.AddDetailView(userId, videoId, { recommId, cascadeCreate: true }));
    return;
  }

  const { viewId, portion, seconds, autoPresented } = report;
  await Promise.all([
    db
      .insert(videoWatches)
      .values({ userId, videoId, portion, seconds: Math.round(seconds) })
      .onConflictDoUpdate({
        target: [videoWatches.userId, videoWatches.videoId],
        set: {
          portion: sql`greatest(${videoWatches.portion}, excluded.portion)`,
          seconds: sql`greatest(${videoWatches.seconds}, excluded.seconds)`,
          updatedAt: sql`now()`,
        },
      })
      .catch((err) => console.error("[watch] save failed:", err.cause?.message ?? err.message)),
    send(
      new requests.SetViewPortion(userId, videoId, portion, {
        sessionId: viewId,
        timeSpent: seconds,
        autoPresented,
        recommId,
        cascadeCreate: true,
      })
    ),
  ]);
}

async function send(request: requests.Request) {
  if (!getRecombeeClient()) return;
  try {
    await sendRecombee(request);
  } catch (err) {
    // 409: a later report of this viewing got there first
    if (err instanceof errors.ResponseError && err.statusCode === 409) return;
    console.error("[recombee] watch failed:", err instanceof Error ? err.message : err);
  }
}
