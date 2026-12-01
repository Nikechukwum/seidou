'use client'

import { useCallback } from 'react'

// ============================================================================
// useAdFrequency — decides whether THIS tap should show an ad, so users are
// not shown one on every tap.
// ----------------------------------------------------------------------------
// With cap = 4 an ad is shown on taps 1, 5, 9, 13, ... (one tap with an ad,
// then 3 without). The count is kept in localStorage per `key`, so it carries
// over page reloads and visits. If storage is blocked (private mode, ...) it
// falls back to an in-memory count for this page visit.
//
// Adsterra has no publisher control over how often a Smartlink is shown (it is
// just a link), so this counter is the frequency cap.
// ============================================================================

const memoryCounts: Record<string, number> = {}

function readCount(storageKey: string): number {
    try {
        const value = Number(localStorage.getItem(storageKey))
        return Number.isFinite(value) && value >= 0 ? value : 0
    } catch {
        return memoryCounts[storageKey] ?? 0
    }
}

function writeCount(storageKey: string, count: number) {
    memoryCounts[storageKey] = count
    try {
        localStorage.setItem(storageKey, String(count))
    } catch {
        // storage blocked: the in-memory count above is used instead
    }
}

export default function useAdFrequency(key: string, cap = 4) {
    const storageKey = `seidou:ad-taps:${key}`

    /**
     * Call once per tap. Returns true when this tap should show an ad, and
     * counts the tap either way.
     */
    const shouldShowAd = useCallback(() => {
        const count = readCount(storageKey)
        writeCount(storageKey, count + 1)
        return count % cap === 0
    }, [storageKey, cap])

    return { shouldShowAd }
}
