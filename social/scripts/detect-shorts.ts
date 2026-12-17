import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";

/**
 * Finds YouTube Shorts among imported videos and moves them to /shorts.
 *
 *   npm run social:detect-shorts             mark the shorts it finds
 *   npm run social:detect-shorts -- --dry    only report, change nothing
 *
 * The JSON import pipeline stores every YouTube link as watch?v=<id>, so the
 * database cannot tell a short from a long video (it only spots /shorts/
 * links). YouTube can: https://www.youtube.com/shorts/<id> answers 200 for a
 * short and redirects (303) to watch?v=<id> for anything else. This asks that
 * for every imported YouTube video still marked kind = 'video'.
 *
 * Only a plain 200 marks a short; a redirect leaves the video as it is, and
 * any other answer (rate limit, network error) is reported and skipped, so a
 * long video is never moved by mistake. Safe to re-run after every import;
 * shorts already marked are not checked again (and stay shorts — see
 * migrations/0006_keep_shorts.sql).
 *
 * Needs DATABASE_URL in .env.local.
 */

const CONCURRENCY = 8;
const TIMEOUT_MS = 15_000;

type Verdict = "short" | "video" | "unknown";

async function checkYouTube(id: string): Promise<Verdict> {
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${encodeURIComponent(id)}`, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Without it YouTube answers every request with its cookie-consent page
      headers: { Cookie: "SOCS=CAI" },
    });
    if (res.status === 200) return "short";
    const location = res.headers.get("location") ?? "";
    if (res.status >= 300 && res.status < 400 && /\/watch\?v=/.test(location)) return "video";
    return "unknown";
  } catch {
    return "unknown";
  }
}

async function main() {
  const dry = process.argv.includes("--dry");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env.local.");
  const sql = postgres(url, { prepare: false, max: 2 });

  try {
    const rows = await sql<{ id: string; youtube_id: string; channel: string; title: string }[]>`
      select v.id, v.youtube_id, u.display_name as channel, v.title
        from public.videos v
        join public.users u on u.id = v.user_id
       where v.kind = 'video'
         and v.youtube_id is not null
         and v.mux_asset_id is null
       order by v.created_at desc
    `;
    console.log(`Checking ${rows.length} imported YouTube videos marked as long videos${dry ? " (dry run)" : ""}...`);

    const shorts: (typeof rows)[number][] = [];
    let unknown = 0;
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < rows.length) {
        const row = rows[next++];
        const verdict = await checkYouTube(row.youtube_id);
        if (verdict === "short") shorts.push(row);
        else if (verdict === "unknown") unknown++;
        if (++done % 100 === 0) console.log(`  ${done}/${rows.length}`);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    const perChannel = new Map<string, number>();
    for (const s of shorts) perChannel.set(s.channel, (perChannel.get(s.channel) ?? 0) + 1);
    console.log(`\nShorts found: ${shorts.length}`);
    for (const [channel, n] of [...perChannel].sort((a, b) => b[1] - a[1])) console.log(`  ${channel}: ${n}`);
    if (unknown) console.log(`Could not check ${unknown} (YouTube did not answer clearly); re-run later to retry them.`);

    if (dry || shorts.length === 0) {
      if (dry) console.log("\nDry run: nothing changed.");
      return;
    }

    const ids = shorts.map((s) => s.id);
    const updated = await sql`
      update public.videos
         set kind = 'short', updated_at = now()
       where id = any(${ids}::uuid[])
         and kind = 'video'
    `;
    console.log(`\nMoved ${updated.count} videos to Shorts.`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
