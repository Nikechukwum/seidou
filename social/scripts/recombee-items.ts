import { config } from "dotenv";
config({ path: ".env.local" });

import { requests } from "recombee-api-client";

import { sendRecombee } from "@/social/lib/recombee/client";
import { ITEM_PROPERTIES } from "@/social/lib/recombee/items";

/**
 * Sets up the item properties and creator groups in Recombee and uploads every public video and
 * Short. The app keeps them up to date afterwards.
 *
 *   npm run social:recombee-items -- --dry    only report
 *   npm run social:recombee-items             properties, then all videos
 *
 * Safe to re-run. Needs DATABASE_URL, YOUTUBE_API_KEY and the RECOMBEE_*
 * settings in .env.local.
 */

async function main() {
  const dry = process.argv.includes("--dry");
  console.log(`Recombee database: ${process.env.RECOMBEE_DATABASE_ID}${dry ? " (dry run)" : ""}`);

  const existing = (await sendRecombee(new requests.ListItemProperties())) as { name: string; type: string }[];
  const types = new Map(existing.map((p) => [p.name, p.type]));
  for (const [name, { type, role }] of Object.entries(ITEM_PROPERTIES)) {
    const current = types.get(name);
    if (current === type) continue;
    if (current) throw new Error(`Recombee has "${name}" as ${current}, expected ${type}.`);
    console.log(`${dry ? "Would create" : "Creating"} item property ${name} (${type})`);
    if (!dry) await sendRecombee(new requests.AddItemProperty(name, type, role ? { role } : undefined));
  }

  // Groups items by creator, for the "Maximum Items per Segment" constraint
  const { segmentations } = (await sendRecombee(new requests.ListSegmentations("items"))) as {
    segmentations: { segmentationId: string }[];
  };
  if (!segmentations.some((s) => s.segmentationId === "creator")) {
    console.log(`${dry ? "Would create" : "Creating"} segmentation creator`);
    if (!dry) {
      await sendRecombee(
        new requests.CreatePropertyBasedSegmentation("creator", "items", "creator_key", { title: "Creator" })
      );
    }
  }

  // Imported here: the database module reads DATABASE_URL as it loads
  const { syncRecombeeItems } = await import("@/social/lib/recombee/sync-items");
  const result = await syncRecombeeItems({ all: true }, { dry });
  console.log(`${dry ? "Would send" : "Sent"} ${result.sent}, hidden ${result.hidden}, failed ${result.failed}`);
  process.exit(result.failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
