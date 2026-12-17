/**
 * Is this YouTube video a Short?
 *
 * The JSON import pipeline stores every YouTube link as watch?v=<id>, so the
 * database cannot tell a short from a long video. YouTube can:
 * https://www.youtube.com/shorts/<id> answers 200 for a short and redirects
 * (303) to watch?v=<id> for anything else.
 *
 * Only a plain 200 counts as a short; a redirect to watch?v= is a long video,
 * and any other answer (rate limit, network error, consent page) is
 * "unknown", so a long video is never moved by mistake.
 *
 * Used by social/scripts/detect-shorts.ts and app/api/social/detect-shorts.
 */

export type ShortVerdict = "short" | "video" | "unknown";

const TIMEOUT_MS = 15_000;
const CONCURRENCY = 8;

export async function checkYouTubeShort(youtubeId: string): Promise<ShortVerdict> {
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${encodeURIComponent(youtubeId)}`, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Without it YouTube answers every request with its cookie-consent page
      headers: { Cookie: "SOCS=CAI" },
      cache: "no-store",
    });
    if (res.status === 200) return "short";
    const location = res.headers.get("location") ?? "";
    if (res.status >= 300 && res.status < 400 && /\/watch\?v=/.test(location)) return "video";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** Checks many videos, a few at a time. Returns the shorts and how many could not be checked. */
export async function findShorts<T extends { youtube_id: string }>(
  rows: T[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ shorts: T[]; unknown: number }> {
  const shorts: T[] = [];
  let unknown = 0;
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < rows.length) {
      const row = rows[next++];
      const verdict = await checkYouTubeShort(row.youtube_id);
      if (verdict === "short") shorts.push(row);
      else if (verdict === "unknown") unknown++;
      onProgress?.(++done, rows.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));
  return { shorts, unknown };
}
