'use client'

// ============================================================================
// FRUIT FLIGHT OVERLAY — the start of phase 3 (manifestation) for the fruits
// aimed at other players (Divide / Swap / Steal / Freeze).
// ----------------------------------------------------------------------------
// The moment growth ends the grown fruit leaves the caster's card and flies to
// every target card, then rests there until the server reports the result and
// the fruit's own effect takes over. It shows no outcome, so it is right
// whether the target is hit, shields or mirrors.
// ============================================================================

import { useLayoutEffect, useState } from 'react'
import { motion } from 'motion/react'
import AbilityFruitOrb from '@/components/AbilityFruitOrb'
import { getAbilityFruit } from '@/lib/abilityFruits'
import { AbilityInteraction, effectFruitId } from '@/lib/abilityInteractions'

const SIZE = 56

type Point = { x: number; y: number }

/** Where the grown fruit sits on a card (same spot as FruitLifecycleOverlay). */
function fruitSpot(userId: string): Point | null {
    const r = document.querySelector<HTMLElement>(`[data-divide-card="${userId}"]`)?.getBoundingClientRect()
    return r ? { x: r.right - 16 - SIZE, y: r.top + r.height / 2 - SIZE / 2 } : null
}

export default function FruitFlightOverlay({ interaction, durationMs }: { interaction: AbilityInteraction; durationMs: number }) {
    const [path, setPath] = useState<{ from: Point; to: Point[] } | null>(null)
    const { actor_user_id: actorId, target_user_ids: targetIds } = interaction
    const targetKey = targetIds.join(',')

    useLayoutEffect(() => {
        const from = fruitSpot(actorId)
        const to = targetKey.split(',').map(fruitSpot).filter((p): p is Point => p !== null)
        setPath(from ? { from, to } : null)
    }, [actorId, targetKey])

    const fruit = getAbilityFruit(effectFruitId(interaction.effect_type) ?? '')
    if (!fruit || !path) return null
    const art = { ...fruit, image: fruit.animationImage ?? fruit.image }

    return (
        <div className="pointer-events-none fixed inset-0 z-[70]">
            {path.to.map((to, i) => (
                <motion.div
                    key={i}
                    className="absolute left-0 top-0"
                    initial={{ x: path.from.x, y: path.from.y }}
                    animate={{ x: to.x, y: to.y }}
                    transition={{ duration: durationMs / 1000, ease: 'easeInOut' }}
                >
                    <AbilityFruitOrb fruit={art} size={SIZE} glow />
                </motion.div>
            ))}
        </div>
    )
}
