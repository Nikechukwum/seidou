import { NextRequest, NextResponse } from 'next/server'
import { sql } from 'drizzle-orm'
import { db } from '@/social/db'
import { createClient } from '@/lib/supabase/server'
import { convertAirtime, newVtuRef } from '@/lib/vtuafrica'
import { isAirtimeNetwork } from '@/lib/vtuNumbers'
import { airtimeNumberFor } from '@/lib/airtimeNumber'

// ============================================================================
// /api/wallet/airtime-deposit — "Fund with Airtime"
//   GET                                      -> the user's recent deposits
//   POST { network, amount, sender_number }  -> saves a pending deposit and
//        tells VTUAfrica the airtime was sent (convert). The wallet is NOT
//        credited here: the deposit stays 'pending' until the team confirms
//        it on VTUAfrica and credits it.
// ============================================================================

const MIN_AMOUNT = 100
const PHONE_RE = /^0\d{10}$/

type DepositRow = {
    id: string
    network: string
    amount: string
    sender_number: string
    status: string
    created_at: string
}

async function signedInUser() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    return user
}

export async function GET() {
    const user = await signedInUser()
    if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
    try {
        const rows = await db.execute<DepositRow>(sql`
            select id, network, amount, sender_number, status, created_at
              from public.airtime_deposits
             where user_id = ${user.id}
             order by created_at desc
             limit 10
        `)
        return NextResponse.json({ deposits: rows.map((r) => ({ ...r, amount: Number(r.amount) })) })
    } catch (err) {
        console.error('[wallet/airtime-deposit] list failed:', err)
        return NextResponse.json({ deposits: [] })
    }
}

export async function POST(request: NextRequest) {
    const user = await signedInUser()
    if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })

    let body: { network?: unknown; amount?: unknown; sender_number?: unknown }
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    }

    const network = body.network
    if (!isAirtimeNetwork(network)) {
        return NextResponse.json({ error: 'Select a network.' }, { status: 400 })
    }
    const siteNumber = await airtimeNumberFor(network)
    if (!siteNumber) {
        return NextResponse.json({ error: 'Airtime deposits are not available on this network yet.' }, { status: 400 })
    }
    const amount = Number(body.amount)
    if (!Number.isInteger(amount) || amount < MIN_AMOUNT) {
        return NextResponse.json({ error: `Enter a whole amount of ₦${MIN_AMOUNT} or more.` }, { status: 400 })
    }
    const senderNumber = String(body.sender_number ?? '').replace(/\D/g, '')
    if (!PHONE_RE.test(senderNumber)) {
        return NextResponse.json({ error: 'Enter the 11-digit number you sent the airtime from.' }, { status: 400 })
    }

    const ref = newVtuRef()
    let deposit: DepositRow
    try {
        const rows = await db.execute<DepositRow>(sql`
            insert into public.airtime_deposits (user_id, network, amount, sender_number, site_number, vtu_ref)
            values (${user.id}, ${network}, ${amount}, ${senderNumber}, ${siteNumber}, ${ref})
         returning id, network, amount, sender_number, status, created_at
        `)
        deposit = rows[0]
    } catch (err) {
        console.error('[wallet/airtime-deposit] save failed:', err)
        return NextResponse.json({ error: 'Could not save your deposit. Please try again.' }, { status: 500 })
    }

    // Tell VTUAfrica. Never retried automatically: a convert for airtime that
    // never arrived can get the VTUAfrica account blocked. Whatever happens,
    // the deposit is saved, so the team can still check it by its reference.
    const origin = request.nextUrl.origin
    const webhookUrl = origin.includes('localhost') ? undefined : `${origin}/api/airtime-to-cash/webhook`
    let vtu: unknown
    try {
        vtu = await convertAirtime({
            network,
            sender: user.email ?? user.id,
            senderNumber,
            amount,
            ref,
            sitePhone: siteNumber,
            webhookUrl,
        })
    } catch (err) {
        console.error('[wallet/airtime-deposit] convert failed:', { ref, err })
        vtu = { error: err instanceof Error ? err.message : String(err) }
    }
    try {
        await db.execute(sql`
            update public.airtime_deposits
               set vtu_response = ${JSON.stringify(vtu)}::jsonb, updated_at = now()
             where vtu_ref = ${ref}
        `)
    } catch (err) {
        console.error('[wallet/airtime-deposit] could not store VTU response:', { ref, err })
    }

    return NextResponse.json({ deposit: { ...deposit, amount: Number(deposit.amount) } })
}
