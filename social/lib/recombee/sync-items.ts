import "server-only";
import { sql } from "drizzle-orm";
import { requests } from "recombee-api-client";

import { db } from "@/social/db";
import { fetchYouTubeDetails } from "@/social/lib/youtube-details";

import { getRecombeeClient, sendRecombee } from "./client";
import { hideItemRequest, setItemRequest, type VideoRow } from "./items";

type Scope =
  /** These videos. Ids no longer in the database are hidden in Recombee. */
  | { ids: string[] }
  | { importBatchId: string }
  /** Changed in the last N hours, plus hiding whatever was deleted since. */
  | { changedWithinHours: number }
  | { all: true };

export interface ItemSyncResult {
  sent: number;
  hidden: number;
  failed: number;
}

interface BatchReply {
  code: number;
  json: unknown;
}

async function loadRows(scope: Scope): Promise<VideoRow[]> {
  const where =
    "ids" in scope
      ? sql`v.id = any(${`{${scope.ids.join(",")}}`}::uuid[])`
      : "importBatchId" in scope
        ? sql`v.import_batch_id = ${scope.importBatchId}`
        : "changedWithinHours" in scope
          ? sql`v.updated_at > now() - make_interval(hours => ${scope.changedWithinHours}::int)`
          : sql`true`;

  const rows = await db.execute<VideoRow & Record<string, unknown>>(sql`
    select v.id, v.title, v.kind, v.duration as "durationMs",
           v.thumbnail_url as "thumbnailUrl", v.youtube_id as "youtubeId",
           v.created_at as "createdAt", c.name as category,
           v.user_id as "userId", u.display_name as channel,
           (p.channel_key is not null) as "isImportedChannel",
           (v.visibility = 'public'
             and (v.source_url is not null or v.mux_status = 'ready')) as "isAvailable"
      from public.videos v
      join public.users u on u.id = v.user_id
      left join public.social_profiles p on p.user_id = v.user_id
      left join public.categories c on c.id = v.category_id
     where ${where}
  `);
  return [...rows];
}

/** Items still shown by Recombee that are no longer in the database. */
async function findRemovedItems(): Promise<string[]> {
  const items = (await sendRecombee(
    new requests.ListItems({ filter: "not 'deleted'" })
  )) as (string | { itemId: string })[];
  const ids = items.map((item) => (typeof item === "string" ? item : item.itemId));
  if (ids.length === 0) return [];

  const rows = await db.execute<{ id: string }>(sql`select id from public.videos`);
  // An empty answer would hide the whole catalogue: treat it as a fault
  if (rows.length === 0) return [];
  const known = new Set(rows.map((row) => row.id));
  return ids.filter((id) => !known.has(id));
}

export async function syncRecombeeItems(scope: Scope, { dry = false } = {}): Promise<ItemSyncResult> {
  if ("ids" in scope && scope.ids.length === 0) return { sent: 0, hidden: 0, failed: 0 };

  const rows = await loadRows(scope);
  const available = rows.filter((row) => row.isAvailable);
  const { details, gone } = await fetchYouTubeDetails(
    available.flatMap((row) => (row.youtubeId ? [row.youtubeId] : []))
  );

  const toSend = available.filter((row) => !(row.youtubeId && gone.has(row.youtubeId)));
  const sending = new Set(toSend.map((row) => row.id));
  // Private, unplayable, or removed from YouTube
  const toHide = new Set(rows.filter((row) => !sending.has(row.id)).map((row) => row.id));
  if ("ids" in scope) scope.ids.filter((id) => !sending.has(id)).forEach((id) => toHide.add(id));
  if (!dry && ("all" in scope || "changedWithinHours" in scope)) {
    (await findRemovedItems()).forEach((id) => toHide.add(id));
  }

  if (dry) return { sent: toSend.length, hidden: toHide.size, failed: 0 };

  const batch: requests.Request[] = [
    ...toSend.map((row) => setItemRequest(row, row.youtubeId ? details.get(row.youtubeId) : undefined)),
    ...[...toHide].map(hideItemRequest),
  ];
  if (batch.length === 0) return { sent: 0, hidden: 0, failed: 0 };

  const replies = (await sendRecombee(new requests.Batch(batch))) as BatchReply[];
  const failures = replies.filter(
    // 404 when hiding: Recombee never had it
    (reply, i) => reply.code >= 300 && !(i >= toSend.length && reply.code === 404)
  );
  if (failures.length) console.error("[recombee] items refused:", failures.length, failures.slice(0, 3));

  return { sent: toSend.length, hidden: toHide.size, failed: failures.length };
}

/** For use after a video changes: logs instead of throwing, and does nothing without Recombee. */
export async function trySyncRecombeeItems(scope: Scope): Promise<void> {
  if (!getRecombeeClient()) return;
  try {
    const result = await syncRecombeeItems(scope);
    console.log("[recombee] items synced:", result);
  } catch (err) {
    console.error("[recombee] item sync failed:", err instanceof Error ? err.message : err);
  }
}
