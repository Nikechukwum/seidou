import { NextResponse } from 'next/server'
import { listBanks, PaystackError } from '@/lib/paystackTransfers'

// GET /api/wallet/banks — the banks a withdrawal can be sent to (Paystack list)
export async function GET() {
    try {
        const banks = await listBanks()
        return NextResponse.json({ banks })
    } catch (err) {
        console.error('[wallet/banks] failed:', err)
        const message = err instanceof PaystackError ? err.message : 'Could not load banks.'
        return NextResponse.json({ error: message }, { status: 502 })
    }
}
