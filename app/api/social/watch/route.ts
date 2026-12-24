import { after, NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { recordWatch, watchReportSchema } from '@/social/lib/recombee/watch'

// ============================================================================
// POST /api/social/watch
// ----------------------------------------------------------------------------
// Opens, watch time and shares (social/modules/watch-tracking). A plain route
// rather than tRPC, because the last report is sent while the page is closing
// and must leave at once.
// ============================================================================

export async function POST(request: NextRequest) {
    const report = watchReportSchema.safeParse(await request.json().catch(() => null))
    if (!report.success) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })

    after(() => recordWatch(user.id, report.data))
    return new NextResponse(null, { status: 204 })
}
