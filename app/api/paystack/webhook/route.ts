import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'crypto'
import { markWithdrawal, refundWithdrawal } from '@/lib/withdrawals'

// ============================================================================
// POST /api/paystack/webhook — Paystack's event notifications.
// Set it in Paystack: Settings > API Keys & Webhooks > Webhook URL
//   https://<your domain>/api/paystack/webhook
// Every request is signed with the secret key (x-paystack-signature, HMAC
// SHA-512 of the raw body); unsigned or wrongly signed requests are refused.
// Handles withdrawals only:
//   transfer.success  -> withdrawal 'success'
//   transfer.failed   -> withdrawal 'failed',   amount put back on the wallet
//   transfer.reversed -> withdrawal 'reversed', amount put back on the wallet
// ============================================================================

export async function POST(request: NextRequest) {
    const secret = process.env.PAYSTACK_SECRET_KEY
    if (!secret) return NextResponse.json({ error: 'Not configured.' }, { status: 500 })

    const raw = await request.text()
    const signature = request.headers.get('x-paystack-signature') ?? ''
    const expected = createHmac('sha512', secret).update(raw).digest('hex')
    const valid = signature.length === expected.length &&
        timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    if (!valid) return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 })

    let event: { event?: string; data?: { reference?: string; transfer_code?: string; reason?: string } }
    try {
        event = JSON.parse(raw)
    } catch {
        return NextResponse.json({ error: 'Invalid body.' }, { status: 400 })
    }

    const reference = event.data?.reference
    try {
        if (reference && reference.startsWith('wd_')) {
            if (event.event === 'transfer.success') {
                await markWithdrawal(reference, { status: 'success', transferCode: event.data?.transfer_code })
            } else if (event.event === 'transfer.failed') {
                await refundWithdrawal(reference, 'failed', event.data?.reason || 'Transfer failed.')
            } else if (event.event === 'transfer.reversed') {
                await refundWithdrawal(reference, 'reversed', event.data?.reason || 'Transfer reversed.')
            }
        }
    } catch (err) {
        // A 500 makes Paystack retry the event later.
        console.error('[paystack/webhook] handling failed:', { event: event.event, reference, err })
        return NextResponse.json({ error: 'Failed.' }, { status: 500 })
    }

    return NextResponse.json({ received: true })
}
