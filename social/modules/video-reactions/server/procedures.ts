import { after } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { db } from "@/social/db";
import { videoReactions } from "@/social/db/schema";
import { syncReaction } from "@/social/lib/recombee/interactions";
import { createTRPCRouter, protectedProcedure } from "@/social/trpc/init";

/**
 * Like and dislike are toggles on the same row: liking a video you already
 * disliked flips it, and liking one you already liked clears it. The
 * composite primary key (user_id, video_id) is what makes the upsert work.
 */
export const videoReactionsRouter = createTRPCRouter({
  like: protectedProcedure
    .input(z.object({ videoId: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      const { videoId } = input;
      const { id: userId } = ctx.user;
      after(() => syncReaction(userId, videoId));

      const [existing] = await db
        .select()
        .from(videoReactions)
        .where(
          and(
            eq(videoReactions.videoId, videoId),
            eq(videoReactions.userId, userId),
            eq(videoReactions.type, "like")
          )
        );

      // Already liked: tapping again removes the reaction.
      if (existing) {
        const [deleted] = await db
          .delete(videoReactions)
          .where(
            and(
              eq(videoReactions.userId, userId),
              eq(videoReactions.videoId, videoId)
            )
          )
          .returning();

        return deleted;
      }

      const [created] = await db
        .insert(videoReactions)
        .values({ userId, videoId, type: "like" })
        .onConflictDoUpdate({
          target: [videoReactions.userId, videoReactions.videoId],
          set: { type: "like" },
        })
        .returning();

      return created;
    }),

  dislike: protectedProcedure
    .input(z.object({ videoId: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      const { videoId } = input;
      const { id: userId } = ctx.user;
      after(() => syncReaction(userId, videoId));

      const [existing] = await db
        .select()
        .from(videoReactions)
        .where(
          and(
            eq(videoReactions.videoId, videoId),
            eq(videoReactions.userId, userId),
            eq(videoReactions.type, "dislike")
          )
        );

      if (existing) {
        const [deleted] = await db
          .delete(videoReactions)
          .where(
            and(
              eq(videoReactions.userId, userId),
              eq(videoReactions.videoId, videoId)
            )
          )
          .returning();

        return deleted;
      }

      const [created] = await db
        .insert(videoReactions)
        .values({ userId, videoId, type: "dislike" })
        .onConflictDoUpdate({
          target: [videoReactions.userId, videoReactions.videoId],
          set: { type: "dislike" },
        })
        .returning();

      return created;
    }),
});
