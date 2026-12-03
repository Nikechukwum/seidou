'use client'

import { useEffect, useRef, useState } from 'react'
import { ADSTERRA_NATIVE_SCRIPT, nativeContainerId } from '@/lib/adsterra'

// ============================================================================
// Adsterra Native Banner — an ad styled like the content around it, shown in
// a card that matches the Reward Hub cards, with a small "Sponsored" label.
// Adsterra allows ONE copy of a native code per page, so each banner on a
// page needs a different `src` (see ADSTERRA_NATIVE_SCRIPTS).
// Renders nothing until its code is set.
// If no ad arrives (an ad blocker or private DNS blocks it, or Adsterra has none
// for this visitor), the card is hidden instead of left as an empty box.
// ============================================================================

/** How long to wait for an ad before hiding the empty card. */
const NO_AD_AFTER_MS = 10_000

export const AdsterraNativeBanner = ({ src = ADSTERRA_NATIVE_SCRIPT }: { src?: string }) => {
    const hostRef = useRef<HTMLDivElement>(null)
    const containerId = nativeContainerId(src)
    const [empty, setEmpty] = useState(false)

    useEffect(() => {
        const host = hostRef.current
        if (!host || !containerId) return

        // The script looks for its container by id when it runs, so the
        // container must exist first. Both are created fresh on every visit
        // to the page (the app does not reload between pages).
        const container = document.createElement('div')
        container.id = containerId
        const script = document.createElement('script')
        script.async = true
        script.setAttribute('data-cfasync', 'false')
        script.setAttribute('fetchpriority', 'high') // as in Adsterra's code
        script.src = src
        script.onerror = () => setEmpty(true)

        // Filled = the script put something in its container. A late ad (slow
        // network) brings the card back.
        const observer = new MutationObserver(() => setEmpty(container.childElementCount === 0))
        observer.observe(container, { childList: true })
        const timer = setTimeout(() => setEmpty(container.childElementCount === 0), NO_AD_AFTER_MS)
        host.append(container, script)

        return () => {
            observer.disconnect()
            clearTimeout(timer)
            script.onerror = null
            setEmpty(false)
            host.replaceChildren()
        }
    }, [containerId, src])

    if (!containerId) return null

    return (
        <div hidden={empty} className="rounded-2xl border border-gray-200 bg-white px-3 pt-2 pb-3">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Sponsored</p>
            <div ref={hostRef} className="min-h-24 overflow-hidden" />
        </div>
    )
}
