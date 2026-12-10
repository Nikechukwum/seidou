'use client'

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// How long the bar takes to fill before we open Land Wars
const LOAD_DURATION_MS = 2000;

/**
 * Game-style launch screen shown when the Land Wars tab is tapped. It fills
 * the bar while the Land Wars page is prefetched, then replaces itself with
 * that page (so Back from Land Wars never lands here again).
 */
const LandWarsLoading = () => {
    const router = useRouter();
    const [progress, setProgress] = useState(0);

    useEffect(() => {
        router.prefetch('/auction');

        let frame = 0;
        const start = performance.now();
        const tick = (now: number) => {
            const pct = Math.min(100, Math.round(((now - start) / LOAD_DURATION_MS) * 100));
            setProgress(pct);
            if (pct < 100) {
                frame = requestAnimationFrame(tick);
            } else {
                router.replace('/auction');
            }
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [router]);

    return (
        <div className="fixed inset-0 z-50 mx-auto max-w-md bg-white flex flex-col items-center justify-center px-4">
            {/* One line, scaled to the screen width so it never wraps */}
            <h1 className="whitespace-nowrap text-center text-[clamp(2.75rem,17vw,5rem)] font-black leading-none tracking-tighter text-black">
                Land Wars
            </h1>

            <div className="mt-8 w-[62%] h-2.5 rounded-full bg-gray-200 overflow-hidden">
                <div
                    className="h-full rounded-full bg-black"
                    style={{ width: `${progress}%` }}
                />
            </div>
            <span className="mt-4 text-base font-medium text-black tabular-nums">{progress}%</span>
        </div>
    );
}

export default LandWarsLoading;
