'use client'

import { useEffect } from 'react'
import { ADSTERRA_POPUNDER_SCRIPT } from '@/lib/adsterra'

// ============================================================================
// Adsterra Popunder (TEST) — loads the popunder script while this component
// is on the page. Adsterra's script then opens its ad tab behind the app on a
// later tap. Renders nothing visible. Off unless
// NEXT_PUBLIC_ADSTERRA_POPUNDER_SCRIPT is set. See lib/adsterra.ts for why
// its frequency is controlled by Adsterra, not by useAdFrequency.
// ============================================================================

const SCRIPT_ID = 'adsterra-popunder'

export const AdsterraPopunder = () => {
    useEffect(() => {
        if (!ADSTERRA_POPUNDER_SCRIPT || document.getElementById(SCRIPT_ID)) return
        const script = document.createElement('script')
        script.id = SCRIPT_ID
        script.async = true
        script.setAttribute('data-cfasync', 'false')
        script.src = ADSTERRA_POPUNDER_SCRIPT
        document.body.appendChild(script)

        // Removing the tag on leaving the page lets it load again next visit.
        // It cannot undo what the script already set up (see lib/adsterra.ts).
        return () => script.remove()
    }, [])

    return null
}
