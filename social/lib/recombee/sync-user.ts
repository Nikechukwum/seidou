import "server-only";
import { eq, sql } from "drizzle-orm";

import { db } from "@/social/db";
import { socialProfiles, users, videos } from "@/social/db/schema";

import { trySendRecombee } from "./client";
import { setUserRequest, type DeviceInfo, type RecombeeUserRow } from "./users";

/** Sends one user's current details to Recombee. Never throws. */
export async function syncRecombeeUser(userId: string, device?: DeviceInfo) {
  try {
    const [row] = await db
      .select({
        id: users.id,
        gender: socialProfiles.gender,
        country: socialProfiles.country,
        interests: socialProfiles.interests,
        createdAt: users.createdAt,
        isCreator: sql<boolean>`exists (select 1 from ${videos} where ${videos.userId} = ${users.id})`,
        following: sql<RecombeeUserRow["following"]>`coalesce((
               select json_agg(json_build_object(
                        'userId', c.id, 'channel', c.display_name,
                        'isImportedChannel', cp.channel_key is not null))
                 from public.subscriptions s
                 join public.users c on c.id = s.creator_id
                 left join public.social_profiles cp on cp.user_id = c.id
                where s.viewer_id = ${users.id}
             ), '[]'::json)`,
      })
      .from(users)
      .innerJoin(socialProfiles, eq(socialProfiles.userId, users.id))
      .where(eq(users.id, userId))
      .limit(1);
    if (!row) return;

    await trySendRecombee(setUserRequest(row, device), `user ${userId}`);
  } catch (err) {
    console.error("[recombee] user sync failed:", userId, err);
  }
}
