'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

// Land Wars background music: starts on the loading screen, carries on through
// the main menu, store, tables and games, and stops when the user leaves Land
// Wars. One <audio> element for the whole app, so moving between Land Wars
// pages never restarts the track.
// Phones get the AAC version (~1 MB instead of the ~10 MB WAV) to save data.
const MUSIC_WAV = '/sounds/combined_longer_loop_background_louder_plus.wav'
const MUSIC_AAC = '/sounds/combined_longer_loop_background_louder_plus.aac'
const LAND_WARS_PATH = /^\/(auction|land-wars)(\/|$)/

let music: HTMLAudioElement | null = null

function isMobile(): boolean {
    const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } }
    if (nav.userAgentData?.mobile) return true
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent)) return true
    // iPadOS reports itself as a Mac; a touch screen gives it away
    return nav.platform === 'MacIntel' && nav.maxTouchPoints > 1
}

function musicUrl(): string {
    const canPlayAac = new Audio().canPlayType('audio/aac') !== ''
    return isMobile() && canPlayAac ? MUSIC_AAC : MUSIC_WAV
}

function getMusic(): HTMLAudioElement {
    if (!music) {
        music = new Audio(musicUrl())
        music.loop = true
        music.preload = 'auto'
    }
    return music
}

export function BackgroundMusic() {
    const pathname = usePathname()
    const inLandWars = LAND_WARS_PATH.test(pathname)

    useEffect(() => {
        if (!inLandWars) {
            music?.pause()
            return
        }

        const audio = getMusic()
        // Browsers block sound until the user has interacted with the page
        // (e.g. Land Wars opened straight from a link), so if the first try is
        // refused, start on the next tap or key press.
        const start = () => {
            if (document.visibilityState !== 'visible') return
            audio.play().catch(() => {})
        }
        const onVisibility = () => {
            if (document.visibilityState === 'visible') start()
            else audio.pause()
        }

        start()
        document.addEventListener('pointerdown', start, true)
        document.addEventListener('keydown', start, true)
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
            document.removeEventListener('pointerdown', start, true)
            document.removeEventListener('keydown', start, true)
            document.removeEventListener('visibilitychange', onVisibility)
        }
    }, [inLandWars])

    return null
}
