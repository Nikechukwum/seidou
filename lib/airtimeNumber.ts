import "server-only";
import { verifyAirtime2Cash } from "@/lib/vtuafrica";
import { AirtimeNetwork, vtuNumberFor } from "@/lib/vtuNumbers";

// ============================================================================
// The number a user must transfer airtime to, per network.
// Asked from VTUAfrica (Airtime2Cash verify -> description.Phone_Number), the
// number VTUAfrica assigns to our account for that network. Kept for 10
// minutes. If VTUAfrica cannot be reached or gives no number, the
// NEXT_PUBLIC_VTU_<NETWORK>_NUMBER setting is used instead (lib/vtuNumbers.ts).
// ============================================================================

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<AirtimeNetwork, { at: number; number: string }>();

export async function airtimeNumberFor(network: AirtimeNetwork): Promise<string | null> {
    const hit = cache.get(network);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.number;

    try {
        // Don't keep the user waiting on a slow VTUAfrica: give up after 8s
        const vtu = await Promise.race([
            verifyAirtime2Cash(network),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), 8000)),
        ]);
        const phone = (vtu.description as Record<string, unknown> | undefined)?.Phone_Number;
        if (String(vtu.code) === "101" && typeof phone === "string" && phone.trim()) {
            const number = phone.trim();
            cache.set(network, { at: Date.now(), number });
            return number;
        }
        console.error("[airtime-number] VTUAfrica gave no number:", { network, vtu });
    } catch (err) {
        console.error("[airtime-number] VTUAfrica lookup failed:", { network, err });
    }
    return vtuNumberFor(network);
}
