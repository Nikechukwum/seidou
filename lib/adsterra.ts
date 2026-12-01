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
//   NEXT_PUBLIC_ADSTERRA_POPUNDER_SCRIPT Popunder (TEST): the src of its script.
//                                        Remove the variable to switch it off.
//
// POPUNDER CAVEATS (why it is a test): once its script has loaded it fires on
// ANY tap, not only Claim, and Adsterra sets how often (default 4 per 2
// hours), so our 1-in-4 Claim cap does not apply to it. The app does not
// reload between pages, so after visiting the Reward Hub it can still fire on
// other pages until a reload. A browser also allows only one new tab per tap,
// so on a Claim tap it may block the Smartlink (or the other way round).
// ============================================================================

export const ADSTERRA_NATIVE_SCRIPT = process.env.NEXT_PUBLIC_ADSTERRA_NATIVE_SCRIPT ?? ''
export const ADSTERRA_SMARTLINK_URL = process.env.NEXT_PUBLIC_ADSTERRA_SMARTLINK_URL ?? ''
export const ADSTERRA_POPUNDER_SCRIPT = process.env.NEXT_PUBLIC_ADSTERRA_POPUNDER_SCRIPT ?? ''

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
