import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { airtimeNumberFor } from '@/lib/airtimeNumber'
import { isAirtimeNetwork } from '@/lib/vtuNumbers'

// GET /api/wallet/airtime-number?network=mtn -> { number } (the VTUAfrica number to send airtime to)
export async function GET(request: NextRequest) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })

    const network = request.nextUrl.searchParams.get('network')
    if (!isAirtimeNetwork(network)) {
        return NextResponse.json({ error: 'Select a network.' }, { status: 400 })
    }
    const number = await airtimeNumberFor(network)
    if (!number) {
        return NextResponse.json({ error: 'Airtime deposits are not available on this network yet.' }, { status: 503 })
    }
    return NextResponse.json({ number })
}
