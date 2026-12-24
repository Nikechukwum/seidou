import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { syncRecombeeItems } from '@/social/lib/recombee/sync-items'

// ============================================================================
// GET /api/social/recombee/sync-items
// ----------------------------------------------------------------------------
// Daily safety net, run by the Vercel cron in vercel.json. Videos are sent to
// Recombee as they change; this catches whatever was missed (edits made
// straight in the database, videos deleted by the import app).
// Vercel sends `Authorization: Bearer <CRON_SECRET>`.
// ============================================================================

export const maxDuration = 60

// Two days, so one missed run loses nothing
const CHANGED_WITHIN_HOURS = 48

function authorized(request: NextRequest): boolean {
    const secret = process.env.CRON_SECRET
    if (!secret) return false
    const given = Buffer.from(request.headers.get('authorization') ?? '')
    const expected = Buffer.from(`Bearer ${secret}`)
    return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function GET(request: NextRequest) {
    if (!authorized(request)) {
        return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
    }
    try {
        const result = await syncRecombeeItems({ changedWithinHours: CHANGED_WITHIN_HOURS })
        console.log('[recombee/sync-items]', result)
        return NextResponse.json(result)
    } catch (err) {
        console.error('[recombee/sync-items] failed:', err instanceof Error ? err.message : err)
        return NextResponse.json({ error: 'Sync failed.' }, { status: 500 })
    }
}
