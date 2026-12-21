import { requests } from "recombee-api-client";

import { sendRecombee } from "./client";

/**
 * Scenario names. Each must exist in the Recombee Admin UI (Scenarios >
 * Create Scenario), or Recombee answers 400 and the fallback feed is shown.
 */
export const HOME_SCENARIO = "home";

export interface Recommendation {
  /** Identifies this list: used to page it and to credit it for what gets watched. */
  recommId: string;
  ids: string[];
}

// Someone is waiting for the page, and there is a fallback: give up early
const WHILE_WAITING = { attempts: 2, timeoutMs: 2000 };

// Lists already shown are pushed down for a day, so a new visit looks different
const ROTATION_RATE = 0.3;
const ROTATION_SECONDS = 24 * 60 * 60;

// Interests and followed creators first, with a nudge for the last 30 days
const HOME_BOOSTER = [
  `(if 'category' in context_user["interests"] then 2 else 1)`,
  `(if 'creator_key' in context_user["followed_creators"] then 1.5 else 1)`,
  `(if now() - 'published_at' < ${30 * 24 * 60 * 60} then 1.3 else 1)`,
].join(" * ");

async function ask(request: requests.Request): Promise<Recommendation> {
  const reply = (await sendRecombee(request, WHILE_WAITING)) as {
    recommId: string;
    recomms: { id: string }[];
  };
  return { recommId: reply.recommId, ids: reply.recomms.map((item) => item.id) };
}

/** Long videos picked for this user, optionally from one category (slug). */
export function recommendHome(userId: string, count: number, category?: string) {
  const filter = [
    `not 'deleted'`,
    `'type' == "video"`,
    ...(category ? [`'category' == ${JSON.stringify(category)}`] : []),
  ].join(" and ");

  return ask(
    new requests.RecommendItemsToUser(userId, count, {
      scenario: HOME_SCENARIO,
      cascadeCreate: true,
      filter,
      booster: HOME_BOOSTER,
      rotationRate: ROTATION_RATE,
      rotationTime: ROTATION_SECONDS,
    })
  );
}

/** The next items of a list, never repeating one. Works for 30 minutes after the list was made. */
export function recommendNext(recommId: string, count: number) {
  return ask(new requests.RecommendNextItems(recommId, count));
}
