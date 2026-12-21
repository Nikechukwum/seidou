import { after, NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { sql } from 'drizzle-orm'
import { db } from '@/social/db'
import { findShorts } from '@/social/lib/youtube-shorts'
import { trySyncRecombeeItems } from '@/social/lib/recombee/sync-items'

// ============================================================================
// POST /api/social/detect-shorts   { batch_id?: uuid, dry?: boolean }
// ----------------------------------------------------------------------------
// Moves YouTube Shorts that were imported as long videos to /shorts (see
// social/lib/youtube-shorts.ts). Called by the database when an import batch
// finishes (social/db/migrations/0007_auto_detect_shorts.sql), with that
// batch's id. Without batch_id it checks every imported long video, up to
// MAX_PER_CALL of the newest.
// Requires `Authorization: Bearer <SHORTS_WEBHOOK_SECRET>`.
// ============================================================================

export const maxDuration = 60

const MAX_PER_CALL = 600
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function authorized(request: NextRequest): boolean {
    const secret = process.env.SHORTS_WEBHOOK_SECRET
    if (!secret) return false
    const given = request.headers.get('authorization') ?? ''
    const expected = `Bearer ${secret}`
    return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

export async function POST(request: NextRequest) {
    if (!authorized(request)) {
        return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
    }

    let body: { batch_id?: unknown; dry?: unknown } = {}
    try {
        body = await request.json()
    } catch {
        // no body: check everything
    }
    const batchId = typeof body.batch_id === 'string' && UUID_RE.test(body.batch_id) ? body.batch_id : null
    const dry = body.dry === true

    try {
        const rows = await db.execute<{ id: string; youtube_id: string }>(sql`
            select v.id, v.youtube_id
              from public.videos v
             where v.kind = 'video'
               and v.youtube_id is not null
               and v.mux_asset_id is null
               ${batchId ? sql`and v.import_batch_id = ${batchId}` : sql``}
             order by v.created_at desc
             limit ${MAX_PER_CALL}
        `)

        const { shorts, unknown } = await findShorts([...rows])

        let moved = 0
        if (!dry && shorts.length > 0) {
            const ids = shorts.map((s) => s.id)
            const updated = await db.execute(sql`
                update public.videos
                   set kind = 'short', updated_at = now()
                 where id = any(${`{${ids.join(',')}}`}::uuid[])
                   and kind = 'video'
            `)
            moved = updated.count ?? shorts.length
        }

        // The import is sorted now, so send its videos to Recombee
        if (!dry) {
            after(() => trySyncRecombeeItems(
                batchId ? { importBatchId: batchId } : { ids: shorts.map((s) => s.id) }
            ))
        }

        console.log('[social/detect-shorts]', { batchId, checked: rows.length, shorts: shorts.length, moved, unknown, dry })
        return NextResponse.json({ batch_id: batchId, checked: rows.length, shorts: shorts.length, moved, unknown, dry })
    } catch (err) {
        console.error('[social/detect-shorts] failed:', { batchId, err })
        return NextResponse.json({ error: 'Detection failed.' }, { status: 500 })
    }
}
