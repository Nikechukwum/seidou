import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { resolveAccount } from '@/lib/paystackTransfers'

// POST /api/wallet/resolve-account { bank_code, account_number } -> { account_name }
export async function POST(request: NextRequest) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })

    let body: { bank_code?: unknown; account_number?: unknown }
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    }
    const bankCode = String(body.bank_code ?? '').trim()
    const accountNumber = String(body.account_number ?? '').trim()
    if (!bankCode || !/^\d{10}$/.test(accountNumber)) {
        return NextResponse.json({ error: 'Enter a bank and a 10-digit account number.' }, { status: 400 })
    }

    try {
        const { accountName } = await resolveAccount(accountNumber, bankCode)
        return NextResponse.json({ account_name: accountName })
    } catch (err) {
        console.error('[wallet/resolve-account] failed:', err)
        return NextResponse.json({ error: 'We could not find this account. Check the bank and account number.' }, { status: 400 })
    }
}
