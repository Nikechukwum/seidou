/** Never more than this many videos in a row from one creator, while there is a choice. */
export const MAX_IN_A_ROW = 2;

/**
 * Moves items as little as possible so that no creator gets more than
 * MAX_IN_A_ROW in a row. `before` holds the creators that end the previous
 * page. If only one creator is left, they follow each other.
 */
export function spreadCreators<T extends { creator: string }>(items: T[], before: string[] = []): T[] {
  const waiting = [...items];
  const creators = [...before];
  const result: T[] = [];

  while (waiting.length > 0) {
    const recent = creators.slice(-MAX_IN_A_ROW);
    const isFull = recent.length === MAX_IN_A_ROW && recent.every((creator) => creator === recent[0]);
    const index = isFull ? waiting.findIndex((item) => item.creator !== recent[0]) : 0;
    const [next] = waiting.splice(Math.max(index, 0), 1);
    creators.push(next.creator);
    result.push(next);
  }
  return result;
}

/** The creator who still gets too many in a row after spreadCreators, if any. */
export function findCrowding(items: { creator: string }[], before: string[] = []): string | null {
  const creators = [...before, ...items.map((item) => item.creator)];
  for (let i = MAX_IN_A_ROW; i < creators.length; i++) {
    const run = creators.slice(i - MAX_IN_A_ROW, i + 1);
    if (run.every((creator) => creator === run[0])) return run[0];
  }
  return null;
}
