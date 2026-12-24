import { requests } from "recombee-api-client";

import { creatorKey } from "./items";

/**
 * What Recombee knows about a user. The Recombee user id is users.id, which
 * never changes. No name, email, phone or date of birth is ever sent.
 */
export const USER_PROPERTIES = {
  gender: "string", // "Male" | "Female"; empty for "Prefer not to say"
  country: "string", // ISO code, "NG"
  interests: "set", // category slugs picked in onboarding, ["music", "gaming"]
  language: "string", // browser language, "en"
  platform: "string", // "android" | "ios" | "desktop"
  account_type: "string", // "creator" once they have uploaded a video, else "viewer"
  signup_date: "timestamp",
  followed_creators: "set", // creator_key of each channel they subscribe to
} as const;

export interface RecombeeUserRow {
  id: string;
  gender: string | null;
  country: string | null;
  interests: string[] | null;
  createdAt: Date | string;
  isCreator: boolean;
  /** Channels they subscribe to. */
  following: { userId: string; channel: string; isImportedChannel: boolean }[];
}

export interface DeviceInfo {
  language?: string;
  platform?: string;
}

/** Reads language and platform from the headers of the request the user made. */
export function deviceFromHeaders(headers: Headers): DeviceInfo {
  const language = headers
    .get("accept-language")
    ?.match(/^\s*([a-z]{2,3})\b/i)?.[1]
    ?.toLowerCase();

  const ua = headers.get("user-agent") ?? "";
  const platform = /android/i.test(ua)
    ? "android"
    : /iphone|ipad|ipod/i.test(ua)
      ? "ios"
      : ua
        ? "desktop"
        : undefined;

  return { language, platform };
}

export function setUserRequest(row: RecombeeUserRow, device: DeviceInfo = {}) {
  return new requests.SetUserValues(
    row.id,
    {
      gender: row.gender === "Prefer not to say" ? null : row.gender,
      country: row.country,
      interests: row.interests ?? [],
      account_type: row.isCreator ? "creator" : "viewer",
      // An artist's channels share one key, so following Davido covers DavidoVEVO
      followed_creators: [...new Set(row.following.map(creatorKey))],
      signup_date: new Date(row.createdAt).toISOString(),
      // Left out when unknown, so a backfill never wipes them
      ...(device.language && { language: device.language }),
      ...(device.platform && { platform: device.platform }),
    },
    { cascadeCreate: true }
  );
}
