import { requests } from "recombee-api-client";

import { sendRecombee } from "./client";

/**
 * Scenario per feed. Each must exist in the Recombee Admin UI (Ranked List,
 * Items to User), or Recombee answers 400 and the fallback feed is shown.
 * The settings for both are in social/lib/recombee/README.md.
 */
export const SCENARIOS = { video: "home", short: "shorts" } as const;

export type FeedKind = keyof typeof SCENARIOS;

export interface Recommendation {
  /** Identifies this list: used to page it and to credit it for what gets watched. */
  recommId: string;
  /** creator is one per artist, whichever of their channels it is from. */
  items: { id: string; creator: string; recommId: string }[];
}

// Someone is waiting for the page, and there is a fallback: give up early
const WHILE_WAITING = { attempts: 2, timeoutMs: 2000 };

// Lists already shown are pushed down for a day, so a new visit looks different
const ROTATION_RATE = 0.3;
const ROTATION_SECONDS = 24 * 60 * 60;

// Interests and followed creators first, with a nudge for the last 30 days
const BOOSTER = [
  `(if 'category' in context_user["interests"] then 2 else 1)`,
  `(if 'creator_key' in context_user["followed_creators"] then 1.5 else 1)`,
  `(if now() - 'published_at' < ${30 * 24 * 60 * 60} then 1.3 else 1)`,
].join(" * ");

async function ask(request: requests.Request): Promise<Recommendation> {
  const reply = (await sendRecombee(request, WHILE_WAITING)) as {
    recommId: string;
    recomms: { id: string; values?: { creator_key?: string | null } }[];
  };
  return {
    recommId: reply.recommId,
    items: reply.recomms.map(({ id, values }) => ({
      id,
      creator: values?.creator_key ?? id,
      recommId: reply.recommId,
    })),
  };
}

export function recommendFeed({
  userId,
  kind,
  count,
  category,
  hiddenIds,
  withoutCreator,
}: {
  userId: string;
  kind: FeedKind;
  count: number;
  /** Category slug. */
  category?: string;
  /** Videos not to show, e.g. already watched. */
  hiddenIds: string[];
  /** creator_key of someone to leave out. */
  withoutCreator?: string;
}) {
  const filter = [
    `not 'deleted'`,
    `'type' == "${kind}"`,
    ...(category ? [`'category' == ${JSON.stringify(category)}`] : []),
    ...(hiddenIds.length ? [`'itemId' not in {${hiddenIds.map((id) => `"${id}"`).join(",")}}`] : []),
    ...(withoutCreator ? [`'creator_key' != ${JSON.stringify(withoutCreator)}`] : []),
  ].join(" and ");

  return ask(
    new requests.RecommendItemsToUser(userId, count, {
      scenario: SCENARIOS[kind],
      cascadeCreate: true,
      returnProperties: true,
      includedProperties: ["creator_key"],
      filter,
      booster: BOOSTER,
      rotationRate: ROTATION_RATE,
      rotationTime: ROTATION_SECONDS,
    })
  );
}

/** The next items of a list, never repeating one. Works for 30 minutes after the list was made. */
export function recommendNext(recommId: string, count: number) {
  return ask(new requests.RecommendNextItems(recommId, count));
}
