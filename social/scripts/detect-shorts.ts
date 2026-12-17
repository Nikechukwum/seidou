import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";
import { findShorts } from "@/social/lib/youtube-shorts";

/**
 * Finds YouTube Shorts among imported videos and moves them to /shorts.
 *
 *   npm run social:detect-shorts             mark the shorts it finds
 *   npm run social:detect-shorts -- --dry    only report, change nothing
 *
 * Checks every imported YouTube video still marked kind = 'video' (see
 * social/lib/youtube-shorts.ts for how). This runs on its own after each
 * import (migrations/0007_auto_detect_shorts.sql calls
 * app/api/social/detect-shorts); this script is for catching up by hand.
 * Safe to re-run: shorts already marked are not checked again.
 *
 * Needs DATABASE_URL in .env.local.
 */

async function main() {
  const dry = process.argv.includes("--dry");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env.local.");
  const sql = postgres(url, { prepare: false, max: 2 });

  try {
    const rows = await sql<{ id: string; youtube_id: string; channel: string }[]>`
      select v.id, v.youtube_id, u.display_name as channel
        from public.videos v
        join public.users u on u.id = v.user_id
       where v.kind = 'video'
         and v.youtube_id is not null
         and v.mux_asset_id is null
       order by v.created_at desc
    `;
    console.log(`Checking ${rows.length} imported YouTube videos marked as long videos${dry ? " (dry run)" : ""}...`);

    const { shorts, unknown } = await findShorts([...rows], (done, total) => {
      if (done % 100 === 0) console.log(`  ${done}/${total}`);
    });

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
