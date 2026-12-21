import { requests } from "recombee-api-client";

import { SOCIAL_CATEGORIES, toCategorySlug } from "@/social/modules/explore/constants";

/**
 * What Recombee knows about a video or Short. The Recombee item id is
 * videos.id, which never changes.
 *
 * Items are never deleted from Recombee, only marked `deleted` (Recombee's own
 * advice: it keeps the history learned from them). Every scenario must
 * therefore filter with:  not 'deleted'
 */
export const ITEM_PROPERTIES: Record<string, { type: string; role?: string }> = {
  title: { type: "string", role: "title" },
  creator: { type: "string" }, // shown name, "Davido"
  creator_key: { type: "string" }, // one per artist, "davido"; used to mix creators
  category: { type: "string", role: "category" }, // slug, same values as the users' interests
  tags: { type: "set", role: "tags" },
  type: { type: "string" }, // "video" | "short"
  duration_seconds: { type: "int" },
  published_at: { type: "timestamp" },
  thumbnail: { type: "image", role: "primaryImage" },
  language: { type: "string" },
  country: { type: "string" }, // not known for any video yet
  deleted: { type: "boolean" },
};

export interface VideoRow {
  id: string;
  title: string;
  kind: "video" | "short";
  durationMs: number;
  thumbnailUrl: string | null;
  youtubeId: string | null;
  createdAt: Date | string;
  category: string | null;
  userId: string;
  channel: string;
  isImportedChannel: boolean;
  /** Public and playable. */
  isAvailable: boolean;
}

export interface YouTubeDetails {
  durationSeconds: number;
  publishedAt?: string;
  tags: string[];
  language?: string;
}

const MAX_TAGS = 30;

/**
 * One name per artist: "DavidoVEVO" -> "Davido", "BurnaBoyVEVO" -> "Burna Boy",
 * "Wizkid - Topic" -> "Wizkid". Without this an artist's channels count as
 * different creators and the feed's "max per creator" rule lets them through.
 */
export function artistName(channel: string): string {
  const name = channel.trim().replace(/\s+-\s+Topic$/i, "");
  if (!/vevo$/i.test(name)) return name;
  const base = name.replace(/\s*vevo$/i, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  return base || name;
}

/** Imported channels are keyed by artist; real uploaders by their user id, as names can clash. */
export function creatorKey(row: Pick<VideoRow, "channel" | "isImportedChannel" | "userId">): string {
  return (row.isImportedChannel && toCategorySlug(artistName(row.channel))) || row.userId;
}

const CATEGORY_SLUGS = new Set(SOCIAL_CATEGORIES.map((category) => category.slug));

// Older categories that are not in the interests list, under their closest match
const CATEGORY_ALIASES: Record<string, string> = {
  education: "learning",
  "film-and-animation": "movies-shows",
};

export function categorySlug(name: string | null): string | null {
  if (!name) return null;
  const slug = toCategorySlug(name);
  const mapped = CATEGORY_ALIASES[slug] ?? slug;
  return CATEGORY_SLUGS.has(mapped) ? mapped : null;
}

export function setItemRequest(row: VideoRow, youtube?: YouTubeDetails) {
  const duration = youtube?.durationSeconds || Math.round(row.durationMs / 1000);
  return new requests.SetItemValues(
    row.id,
    {
      title: row.title,
      creator: row.isImportedChannel ? artistName(row.channel) : row.channel,
      creator_key: creatorKey(row),
      category: categorySlug(row.category),
      type: row.kind,
      published_at: new Date(youtube?.publishedAt ?? row.createdAt).toISOString(),
      thumbnail: row.thumbnailUrl,
      deleted: false,
      // Left out when unknown, so a later sync without them never wipes them
      ...(duration > 0 && { duration_seconds: duration }),
      ...(youtube?.tags.length && { tags: youtube.tags.slice(0, MAX_TAGS) }),
      ...(youtube?.language && { language: youtube.language }),
    },
    { cascadeCreate: true }
  );
}

/** Hides an item. One Recombee never had answers 404, which is fine. */
export function hideItemRequest(id: string) {
  return new requests.SetItemValues(id, { deleted: true }, { cascadeCreate: false });
}
