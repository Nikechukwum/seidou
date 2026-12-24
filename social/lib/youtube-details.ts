import type { YouTubeDetails } from "./recombee/items";

const BATCH = 50;
const CONCURRENCY = 4;
const TIMEOUT_MS = 10_000;

interface YouTubeItem {
  id: string;
  contentDetails?: { duration?: string };
  snippet?: {
    publishedAt?: string;
    tags?: string[];
    defaultLanguage?: string;
    defaultAudioLanguage?: string;
  };
}

/** ISO 8601 duration ("PT1H2M3S") to seconds. */
const toSeconds = (iso = ""): number => {
  const m = iso.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const [, d = "0", h = "0", min = "0", s = "0"] = m;
  return ((+d * 24 + +h) * 60 + +min) * 60 + +s;
};

/**
 * Duration, tags, language and publish date from the YouTube Data API: one
 * quota unit per 50 videos, of 10,000 free a day.
 *
 * `gone` lists videos YouTube no longer serves (deleted or private). A failed
 * request puts its videos in neither, so an outage never hides anything.
 */
export async function fetchYouTubeDetails(
  ids: string[]
): Promise<{ details: Map<string, YouTubeDetails>; gone: Set<string> }> {
  const details = new Map<string, YouTubeDetails>();
  const gone = new Set<string>();
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key || ids.length === 0) return { details, gone };

  const unique = [...new Set(ids)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += BATCH) batches.push(unique.slice(i, i + BATCH));

  const worker = async () => {
    for (let batch = batches.shift(); batch; batch = batches.shift()) {
      try {
        const url = new URL("https://www.googleapis.com/youtube/v3/videos");
        url.searchParams.set("part", "contentDetails,snippet");
        url.searchParams.set("id", batch.join(","));
        url.searchParams.set("maxResults", String(BATCH));
        url.searchParams.set("key", key);
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        // The URL holds the key, so only the status is logged
        if (!res.ok) throw new Error(`YouTube API ${res.status}`);
        const body = (await res.json()) as { items?: YouTubeItem[] };
        if (!Array.isArray(body.items)) throw new Error("YouTube API sent no items");

        const items = new Map(body.items.map((item) => [item.id, item]));
        for (const id of batch) {
          const item = items.get(id);
          if (!item) {
            gone.add(id);
            continue;
          }
          const language = item.snippet?.defaultAudioLanguage ?? item.snippet?.defaultLanguage;
          details.set(id, {
            durationSeconds: toSeconds(item.contentDetails?.duration),
            publishedAt: item.snippet?.publishedAt,
            tags: (item.snippet?.tags ?? []).map((tag) => tag.toLowerCase()),
            language: language?.split("-")[0].toLowerCase(),
          });
        }
      } catch (err) {
        console.error("[youtube-details] batch failed:", err instanceof Error ? err.message : err);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { details, gone };
}
