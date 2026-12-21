import "server-only";
import { eq, sql } from "drizzle-orm";

import { db } from "@/social/db";
import { socialProfiles, users, videos } from "@/social/db/schema";

import { trySendRecombee } from "./client";
import { setUserRequest, type DeviceInfo } from "./users";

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
