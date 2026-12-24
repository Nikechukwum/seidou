import { ApiClient, errors, type requests } from "recombee-api-client";

/**
 * The one place Seidou talks to Recombee. Server only: it uses the private
 * token, so never import it from a "use client" file. (Not marked
 * `server-only` because the social/scripts/* run it outside Next.js.)
 *
 * Needs RECOMBEE_DATABASE_ID, RECOMBEE_PRIVATE_TOKEN and RECOMBEE_REGION.
 * Without them every call is skipped and the app works as before.
 */

const MAX_ATTEMPTS = 3;
// The client allows most requests 1 second, which a first connection can exceed
const MIN_TIMEOUT_MS = 5000;

let client: ApiClient | null | undefined;

export function getRecombeeClient(): ApiClient | null {
  if (client !== undefined) return client;

  const databaseId = process.env.RECOMBEE_DATABASE_ID?.trim();
  const token = process.env.RECOMBEE_PRIVATE_TOKEN?.trim();
  const region = process.env.RECOMBEE_REGION?.trim();
  if (!databaseId || !token || !region) {
    console.warn("[recombee] not configured, skipping all calls");
    return (client = null);
  }

  try {
    client = new ApiClient(databaseId, token, { region });
  } catch (err) {
    // e.g. an unknown region
    console.error("[recombee] bad configuration:", err instanceof Error ? err.message : err);
    client = null;
  }
  return client;
}

const isRetryable = (err: unknown): boolean => {
  if (err instanceof errors.ResponseError) {
    return err.statusCode === 429 || err.statusCode >= 500;
  }
  // Timeouts and dropped connections
  return true;
};

/** Sends a request, retrying timeouts, rate limits and server errors. Throws if it still fails. */
export async function sendRecombee(
  request: requests.Request,
  { attempts = MAX_ATTEMPTS, timeoutMs = Math.max(request.timeout, MIN_TIMEOUT_MS) } = {}
): Promise<unknown> {
  const recombee = getRecombeeClient();
  if (!recombee) throw new Error("Recombee is not configured.");

  request.timeout = timeoutMs;
  for (let attempt = 1; ; attempt++) {
    try {
      return await recombee.send(request);
    } catch (err) {
      if (attempt >= attempts || !isRetryable(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
}

/** Same, but logs a failure instead of throwing: Recombee must never break the app. */
export async function trySendRecombee(request: requests.Request, label: string): Promise<boolean> {
  if (!getRecombeeClient()) return false;
  try {
    await sendRecombee(request);
    return true;
  } catch (err) {
    console.error(`[recombee] ${label} failed:`, err instanceof Error ? err.message : err);
    return false;
  }
}
