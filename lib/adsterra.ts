// ============================================================================
// ADSTERRA — ad codes for the Reward Hub (app/.../loyalty-rewards/page.tsx).
// ----------------------------------------------------------------------------
// Each code comes from the Adsterra Publisher dashboard (Websites -> the
// Seidou site -> Get code) and is set as an environment variable in
// .env.local AND in Vercel (Settings -> Environment Variables, Production +
// Preview). They are public by nature (they end up in the page), hence
// NEXT_PUBLIC_. When a variable is missing, that ad is simply not shown.
//
//   NEXT_PUBLIC_ADSTERRA_NATIVE_SCRIPT   Native Banner: the src of its script,
//                                        e.g. https://bicea.org/21/
//                                        4caf9ccd51e4b0279f7516c3c34c77ba
//                                        (older codes end in /<id>/invoke.js)
//   NEXT_PUBLIC_ADSTERRA_SMARTLINK_URL   Smartlink: the full link
//
// NO POPUNDER: it was tried and removed. Once its script loads it opens an ad
// on ANY tap (footer nav included), at a frequency Adsterra controls, so it
// cannot be limited to Claim taps. Per the brief, only the Native Banner and
// the Claim-capped Smartlink are kept.
// ============================================================================

export const ADSTERRA_NATIVE_SCRIPT = process.env.NEXT_PUBLIC_ADSTERRA_NATIVE_SCRIPT ?? ''
export const ADSTERRA_SMARTLINK_URL = process.env.NEXT_PUBLIC_ADSTERRA_SMARTLINK_URL ?? ''

/**
 * The id of the <div> the Native Banner script fills: "container-" + the
 * code's id. Adsterra's current codes end with the id
 * (https://bicea.org/21/<id>); older ones end with /<id>/invoke.js.
 */
export function nativeContainerId(scriptSrc: string): string | null {
    const match = scriptSrc.match(/\/([0-9a-f]{16,})(?:\/invoke\.js)?\/?(?:[?#].*)?$/i)
    return match ? `container-${match[1]}` : null
}

/**
 * Opens the Smartlink in a new tab. Must be called directly inside a tap
 * handler (before any await), or the browser's popup blocker stops it.
 */
export function openSmartlink(): void {
    if (!ADSTERRA_SMARTLINK_URL) return
    window.open(ADSTERRA_SMARTLINK_URL, '_blank', 'noopener,noreferrer')
}

/**
 * Native Banner codes. Adsterra allows each code ONCE per page, so every
 * extra ad slot needs its own Native Banner unit (Adsterra -> Add code ->
 * Native Banner). The second one goes in NEXT_PUBLIC_ADSTERRA_NATIVE_SCRIPT_2;
 * until it is set, only one ad shows.
 */
export const ADSTERRA_NATIVE_SCRIPTS = [
    ADSTERRA_NATIVE_SCRIPT,
    process.env.NEXT_PUBLIC_ADSTERRA_NATIVE_SCRIPT_2 ?? '',
].filter((src) => nativeContainerId(src) !== null)

/** How many ads a list of `cards` reward cards should get. */
export function nativeAdCount(cards: number): number {
    const wanted = cards < 4 ? 1 : cards < 10 ? 2 : Math.floor(cards / 5)
    return Math.min(wanted, ADSTERRA_NATIVE_SCRIPTS.length)
}

/**
 * Picks random ("shuffled") card indexes to put an ad AFTER, spread out:
 * the list is split into equal parts and one random spot is picked in each,
 * so two ads never end up next to each other. Never after the very first
 * card when there are more, so a reward is always seen first.
 */
export function shuffledAdSlots(cards: number): number[] {
    const count = nativeAdCount(cards)
    if (cards === 0 || count === 0) return []
    const slots: number[] = []
    const part = cards / count
    for (let i = 0; i < count; i++) {
        const start = Math.max(Math.floor(i * part), cards > 1 ? 1 : 0)
        const end = Math.max(start, Math.floor((i + 1) * part) - 1)
        slots.push(start + Math.floor(Math.random() * (end - start + 1)))
    }
    return slots
}
