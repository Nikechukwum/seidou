import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";
import { requests } from "recombee-api-client";

import { sendRecombee } from "@/social/lib/recombee/client";
import { setUserRequest, USER_PROPERTIES, type RecombeeUserRow } from "@/social/lib/recombee/users";

/**
 * Sets up the user properties in Recombee and uploads everyone who has
 * finished onboarding. New users are sent by the app itself.
 *
 *   npm run social:recombee-users -- --dry           only report
 *   npm run social:recombee-users -- --properties    only create the properties
 *   npm run social:recombee-users                    properties, then users
 *
 * Safe to re-run. Imported channels ("Mr Eazi") are not real users and are
 * skipped. Needs DATABASE_URL and the RECOMBEE_* settings in .env.local.
 */

interface BatchReply {
  code: number;
  json: unknown;
}

async function ensureProperties(dry: boolean) {
  const existing = (await sendRecombee(new requests.ListUserProperties())) as { name: string; type: string }[];
  const types = new Map(existing.map((p) => [p.name, p.type]));

  for (const [name, type] of Object.entries(USER_PROPERTIES)) {
    const current = types.get(name);
    if (current === type) continue;
    if (current) throw new Error(`Recombee has "${name}" as ${current}, expected ${type}.`);
    console.log(`${dry ? "Would create" : "Creating"} user property ${name} (${type})`);
    if (!dry) await sendRecombee(new requests.AddUserProperty(name, type));
  }
}

async function main() {
  const dry = process.argv.includes("--dry");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env.local.");

  console.log(`Recombee database: ${process.env.RECOMBEE_DATABASE_ID}${dry ? " (dry run)" : ""}`);
  await ensureProperties(dry);
  if (process.argv.includes("--properties")) return;

  const sql = postgres(url, { prepare: false, max: 1 });
  try {
    const rows = await sql<RecombeeUserRow[]>`
      select u.id, p.gender, p.country, p.interests, u.created_at as "createdAt",
             exists (select 1 from public.videos v where v.user_id = u.id) as "isCreator",
             coalesce((
               select json_agg(json_build_object(
                        'userId', c.id, 'channel', c.display_name,
                        'isImportedChannel', cp.channel_key is not null))
                 from public.subscriptions s
                 join public.users c on c.id = s.creator_id
                 left join public.social_profiles cp on cp.user_id = c.id
                where s.viewer_id = u.id
             ), '[]'::json) as following
        from public.social_profiles p
        join public.users u on u.id = p.user_id
       where p.onboarded_at is not null
         and p.channel_key is null
    `;
    console.log(`${dry ? "Would send" : "Sending"} ${rows.length} users`);
    if (dry || rows.length === 0) return;

    const replies = (await sendRecombee(
      new requests.Batch(rows.map((row) => setUserRequest(row)))
    )) as BatchReply[];
    const failed = replies.filter((reply) => reply.code >= 300);
    console.log(`Sent ${replies.length - failed.length}, failed ${failed.length}`);
    if (failed.length) {
      console.error(failed.slice(0, 5));
      process.exitCode = 1;
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
