import { z } from "zod";
import { and, eq, getTableColumns, inArray, sql } from "drizzle-orm";

import { db } from "@/social/db";
import {
  categories,
  socialProfiles,
  socialUserColumns,
  users,
  videoReactions,
  videos,
} from "@/social/db/schema";
import { getRecombeeClient } from "@/social/lib/recombee/client";
import { categorySlug } from "@/social/lib/recombee/items";
import { recommendHome, recommendNext } from "@/social/lib/recombee/recommend";
import { toCategorySlug } from "@/social/modules/explore/constants";
import { videoViewCount } from "@/social/modules/videos/server/view-count";
import { baseProcedure, createTRPCRouter } from "@/social/trpc/init";

/**
 * The Home feed: long videos picked by Recombee for the signed-in user.
 *
 * Recombee returns ids only. The videos come from our database, so whatever
 * has just been deleted or made private never shows.
 *
 * Signed-out visitors, and everyone if Recombee cannot answer, get the
 * fallback feed. It never fails because of Recombee.
 */

/** Public long videos by id, in the given order. */
async function loadVideos(ids: string[], categoryId?: string | null) {
  if (ids.length === 0) return [];
  const rows = await db
    .select({
      ...getTableColumns(videos),
      user: socialUserColumns,
      viewCount: videoViewCount(),
      likeCount: db.$count(
        videoReactions,
        and(eq(videoReactions.videoId, videos.id), eq(videoReactions.type, "like"))
      ),
      dislikeCount: db.$count(
        videoReactions,
        and(eq(videoReactions.videoId, videos.id), eq(videoReactions.type, "dislike"))
      ),
    })
    .from(videos)
    .innerJoin(users, eq(videos.userId, users.id))
    .where(
      and(
        inArray(videos.id, ids),
        eq(videos.visibility, "public"),
        eq(videos.kind, "video"),
        categoryId ? eq(videos.categoryId, categoryId) : undefined
      )
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Videos in the viewer's interests first, taking each channel's most watched
 * (then newest) in turns, so no channel fills the page.
 */
async function loadFallback(input: {
  userId: string | null;
  categoryId?: string | null;
  offset: number;
  limit: number;
}) {
  const { userId, categoryId, offset, limit } = input;

  // Interests are slugs, categories are names: match them here
  const [profile] = userId
    ? await db
        .select({ interests: socialProfiles.interests })
        .from(socialProfiles)
        .where(eq(socialProfiles.userId, userId))
        .limit(1)
    : [];
  const interests = new Set(profile?.interests ?? []);
  const liked =
    interests.size && !categoryId
      ? (await db.select({ id: categories.id, name: categories.name }).from(categories))
          .filter((c) => interests.has(categorySlug(c.name) ?? toCategorySlug(c.name)))
          .map((c) => c.id)
      : [];

  const ranked = await db.execute<{ id: string }>(sql`
    select id from (
      select v.id, v.created_at,
             coalesce(v.category_id = any(${`{${liked.join(",")}}`}::uuid[]), false) as liked,
             row_number() over (
               partition by v.user_id
               order by (select count(*) from public.video_views w where w.video_id = v.id) desc,
                        v.created_at desc, v.id
             ) as turn
        from public.videos v
       where v.visibility = 'public'
         and v.kind = 'video'
         ${categoryId ? sql`and v.category_id = ${categoryId}` : sql``}
    ) r
    order by liked desc, turn, created_at desc, id
    offset ${offset} limit ${limit + 1}
  `);

  const ids = ranked.map((row) => row.id);
  return {
    items: await loadVideos(ids.slice(0, limit)),
    recommId: null,
    nextCursor: ids.length > limit ? { offset: offset + limit } : null,
  };
}

export const homeRouter = createTRPCRouter({
  getFeed: baseProcedure
    .input(
      z.object({
        categoryId: z.string().uuid().nullish(),
        cursor: z
          .union([
            z.object({ recommId: z.string().min(1).max(100) }),
            z.object({ offset: z.number().int().min(0) }),
          ])
          .nullish(),
        limit: z.number().int().min(1).max(50),
      })
    )
    .query(async ({ ctx, input }) => {
      const { categoryId, cursor, limit } = input;
      const userId = ctx.authUserId;
      const fallback = (offset: number) => loadFallback({ userId, categoryId, offset, limit });

      // A feed that started on the fallback stays on it
      if (cursor && "offset" in cursor) return fallback(cursor.offset);
      if (!userId || !getRecombeeClient()) return fallback(0);

      let category: string | undefined;
      if (categoryId) {
        const [row] = await db
          .select({ name: categories.name })
          .from(categories)
          .where(eq(categories.id, categoryId))
          .limit(1);
        category = categorySlug(row?.name ?? null) ?? undefined;
        // Not one Recombee knows
        if (!category) return fallback(0);
      }

      try {
        const fresh = () => recommendHome(userId, limit, category);
        // Lists expire after 30 minutes: carry on with a new one. The feed
        // drops whatever it already shows.
        const picked = cursor ? await recommendNext(cursor.recommId, limit).catch(fresh) : await fresh();

        const items = await loadVideos(picked.ids, categoryId);
        if (!cursor && items.length === 0) return fallback(0);

        return {
          items,
          recommId: picked.recommId,
          nextCursor: picked.ids.length === limit ? { recommId: picked.recommId } : null,
        };
      } catch (err) {
        console.error("[recombee] home feed fell back:", err instanceof Error ? err.message : err);
        return fallback(0);
      }
    }),
});
