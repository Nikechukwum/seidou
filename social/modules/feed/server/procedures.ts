import { z } from "zod";
import { and, eq, getTableColumns, inArray, sql } from "drizzle-orm";

import { WATCHED_PORTION } from "@/social/constants";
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
import { recommendFeed, recommendNext, type FeedKind } from "@/social/lib/recombee/recommend";
import { toCategorySlug } from "@/social/modules/explore/constants";
import { videoViewCount } from "@/social/modules/videos/server/view-count";
import { baseProcedure, createTRPCRouter } from "@/social/trpc/init";

import { findCrowding, MAX_IN_A_ROW, spreadCreators } from "./variety";

/**
 * The Home and Shorts feeds: videos picked by Recombee for the signed-in user.
 *
 * Recombee returns ids only. The videos come from our database, so whatever
 * has just been deleted or made private never shows.
 *
 * Signed-out visitors, and everyone if Recombee cannot answer, get the
 * fallback feed. It never fails because of Recombee.
 *
 * Videos the viewer has finished or disliked are left out of both.
 */

// Newest first beyond this; it keeps the request to Recombee a sane size
const MAX_HIDDEN = 3000;

/** What this viewer has finished watching or disliked. */
async function loadHiddenIds(userId: string): Promise<string[]> {
  try {
    const rows = await db.execute<{ id: string }>(sql`
      select id from (
        select video_id as id, updated_at as at from public.video_watches
         where user_id = ${userId} and portion >= ${WATCHED_PORTION}
        union all
        select video_id, updated_at at time zone 'UTC' from public.video_reactions
         where user_id = ${userId} and type = 'dislike'
      ) h
      group by id order by max(at) desc
      limit ${MAX_HIDDEN}
    `);
    return rows.map((row) => row.id);
  } catch (err) {
    // Showing a watched video beats showing no feed
    console.error("[feed] hidden videos not loaded:", err instanceof Error ? err.message : err);
    return [];
  }
}

/** Public videos by id, in the given order. */
async function loadVideos(ids: string[], kind: FeedKind, categoryId?: string | null) {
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
        eq(videos.kind, kind),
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
  kind: FeedKind;
  categoryId?: string | null;
  offset: number;
  limit: number;
  hiddenIds: string[];
  /** Nothing new is left, so show watched videos again. */
  rewatch: boolean;
}): Promise<FeedPage> {
  const { userId, kind, categoryId, offset, limit, rewatch } = input;
  const hiddenIds = rewatch ? [] : input.hiddenIds;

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
         and v.kind = ${kind}
         and v.id <> all(${`{${hiddenIds.join(",")}}`}::uuid[])
         ${categoryId ? sql`and v.category_id = ${categoryId}` : sql``}
    ) r
    order by liked desc, turn, created_at desc, id
    offset ${offset} limit ${limit + 1}
  `);

  const ids = ranked.map((row) => row.id);
  if (ids.length === 0 && offset === 0 && hiddenIds.length > 0) {
    return loadFallback({ ...input, rewatch: true });
  }
  return {
    items: (await loadVideos(ids.slice(0, limit), kind)).map((video) => ({ ...video, recommId: null })),
    nextCursor: ids.length > limit ? { offset: offset + limit, rewatch } : null,
  };
}

const cursorSchema = z.union([
  z.object({
    recommId: z.string().min(1).max(100),
    /** Creators that end the page before, so the next one does not carry on with them. */
    creators: z.array(z.string().max(100)).max(MAX_IN_A_ROW),
    /** A second list without one creator, once that creator had taken over the first. */
    others: z.object({ recommId: z.string().min(1).max(100), without: z.string().max(100) }).optional(),
  }),
  z.object({ offset: z.number().int().min(0), rewatch: z.boolean() }),
]);

interface FeedPage {
  /** recommId: the recommendation each video came from, if any. */
  items: (Awaited<ReturnType<typeof loadVideos>>[number] & { recommId: string | null })[];
  nextCursor: z.infer<typeof cursorSchema> | null;
}

export const feedRouter = createTRPCRouter({
  getForYou: baseProcedure
    .input(
      z.object({
        kind: z.enum(["video", "short"]),
        categoryId: z.string().uuid().nullish(),
        cursor: cursorSchema.nullish(),
        limit: z.number().int().min(1).max(50),
      })
    )
    .query(async ({ ctx, input }): Promise<FeedPage> => {
      const { kind, categoryId, cursor, limit } = input;
      const userId = ctx.authUserId;
      const hidden = userId ? loadHiddenIds(userId) : Promise.resolve([]);
      const fallback = async (offset = 0, rewatch = false) =>
        loadFallback({ userId, kind, categoryId, offset, limit, hiddenIds: await hidden, rewatch });

      // A feed that started on the fallback stays on it
      if (cursor && "offset" in cursor) return fallback(cursor.offset, cursor.rewatch);
      if (!userId || !getRecombeeClient()) return fallback();

      let category: string | undefined;
      if (categoryId) {
        const [row] = await db
          .select({ name: categories.name })
          .from(categories)
          .where(eq(categories.id, categoryId))
          .limit(1);
        category = categorySlug(row?.name ?? null) ?? undefined;
        // Not one Recombee knows
        if (!category) return fallback();
      }

      try {
        const fresh = async (count = limit, withoutCreator?: string) =>
          recommendFeed({ userId, kind, count, category, hiddenIds: await hidden, withoutCreator });
        // Lists expire after 30 minutes: carry on with a new one. The feed
        // drops whatever it already shows.
        const picked = cursor ? await recommendNext(cursor.recommId, limit).catch(() => fresh()) : await fresh();

        let page = spreadCreators(picked.items, cursor?.creators);
        let others = cursor?.others;

        // Someone who watches a lot of one artist gets little else back, so
        // no order helps: bring in other creators from a second list.
        const crowding = findCrowding(page, cursor?.creators);
        if (crowding) {
          const count = Math.ceil(limit / 2);
          const freshOthers = () => fresh(count, crowding);
          const more = await (others?.without === crowding
            ? recommendNext(others.recommId, count).catch(freshOthers)
            : freshOthers()
          ).catch(() => null);
          if (more && more.items.length > 0) {
            others = { recommId: more.recommId, without: crowding };
            const known = new Set(picked.items.map((item) => item.id));
            page = spreadCreators(
              [...picked.items, ...more.items.filter((item) => !known.has(item.id))],
              cursor?.creators
            ).slice(0, limit);
          }
        }

        const recommIds = new Map(page.map((item) => [item.id, item.recommId]));
        const videos = await loadVideos(page.map((item) => item.id), kind, categoryId);
        if (!cursor && videos.length === 0) return fallback();

        return {
          items: videos.map((video) => ({ ...video, recommId: recommIds.get(video.id) ?? null })),
          nextCursor:
            picked.items.length === limit
              ? {
                  recommId: picked.recommId,
                  creators: page.slice(-MAX_IN_A_ROW).map((item) => item.creator),
                  others,
                }
              : null,
        };
      } catch (err) {
        console.error(`[recombee] ${kind} feed fell back:`, err instanceof Error ? err.message : err);
        return fallback();
      }
    }),
});
