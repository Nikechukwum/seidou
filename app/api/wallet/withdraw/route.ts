import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { sql } from 'drizzle-orm'
import { db } from '@/social/db'
import { createClient } from '@/lib/supabase/server'
import { createRecipient, initiateTransfer, listBanks, PaystackError, resolveAccount } from '@/lib/paystackTransfers'
import { currentBalance, markWithdrawal, refundWithdrawal } from '@/lib/withdrawals'

// ============================================================================
// POST /api/wallet/withdraw { amount, bank_code, account_number }
// ----------------------------------------------------------------------------
// 1. checks the bank account with Paystack (the account name comes from the
//    bank, not from the user) and creates a transfer recipient
// 2. takes the amount off users.cash_balance and records the withdrawal, in
//    one database transaction (refused if the balance is too low)
// 3. asks Paystack to send the money. If Paystack refuses, the amount is put
//    straight back. Later failures/reversals come in through the webhook
//    (app/api/paystack/webhook), which also puts the money back.
// ============================================================================

const MIN_WITHDRAWAL = 100

export async function POST(request: NextRequest) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })

    let body: { amount?: unknown; bank_code?: unknown; account_number?: unknown }
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    }

    const amount = Math.round(Number(body.amount) * 100) / 100
    const bankCode = String(body.bank_code ?? '').trim()
    const accountNumber = String(body.account_number ?? '').trim()

    if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL) {
        return NextResponse.json({ error: `Minimum withdrawal is ₦${MIN_WITHDRAWAL}` }, { status: 400 })
    }
    if (!/^\d{10}$/.test(accountNumber)) {
        return NextResponse.json({ error: 'Enter a 10-digit account number.' }, { status: 400 })
    }

    // 1. The bank and the account, checked with Paystack before any money moves
    let bankName: string
    let accountName: string
    let recipientCode: string
    try {
        const bank = (await listBanks()).find((b) => b.code === bankCode)
        if (!bank) return NextResponse.json({ error: 'Choose a bank.' }, { status: 400 })
        bankName = bank.name
        accountName = (await resolveAccount(accountNumber, bankCode)).accountName
        recipientCode = await createRecipient({ name: accountName, accountNumber, bankCode })
    } catch (err) {
        console.error('[wallet/withdraw] account check failed:', err)
        return NextResponse.json({ error: 'We could not verify this bank account. Check the details and try again.' }, { status: 400 })
    }

    // 2. Take the money and record the withdrawal together
    const reference = `wd_${randomUUID().replace(/-/g, '')}`
    let deducted = false
    try {
        await db.transaction(async (tx) => {
            const rows = await tx.execute(sql`
                update public.users
                   set cash_balance = cash_balance - ${amount}::numeric
                 where id = ${user.id}
                   and cash_balance >= ${amount}::numeric
             returning id
            `)
            if (!rows[0]) return
            await tx.execute(sql`
                insert into public.withdrawals
                    (user_id, amount, bank_code, bank_name, account_number, account_name, reference, recipient_code)
                values
                    (${user.id}, ${amount}, ${bankCode}, ${bankName}, ${accountNumber}, ${accountName}, ${reference}, ${recipientCode})
            `)
            deducted = true
        })
    } catch (err) {
        console.error('[wallet/withdraw] could not record withdrawal:', err)
        return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
    }
    if (!deducted) {
        return NextResponse.json({ error: 'Insufficient funds.' }, { status: 400 })
    }

    // 3. Send it
    try {
        const transfer = await initiateTransfer({
            amountNaira: amount,
            recipientCode,
            reference,
            reason: 'Seidou wallet withdrawal',
        })
        if (transfer.status === 'otp') {
            // The Paystack account still asks for an OTP on every transfer,
            // so this one would never go out on its own.
            await refundWithdrawal(reference, 'failed', 'Transfer needs OTP (disable OTP in Paystack settings).')
            return NextResponse.json({
                error: 'Withdrawals are not available right now. Your money has been returned to your wallet.',
                balance: await currentBalance(user.id),
            }, { status: 503 })
        }
        if (transfer.status === 'failed') {
            await refundWithdrawal(reference, 'failed', 'Paystack marked the transfer failed.')
            return NextResponse.json({
                error: 'The transfer failed. Your money has been returned to your wallet.',
                balance: await currentBalance(user.id),
            }, { status: 502 })
        }
        await markWithdrawal(reference, {
            transferCode: transfer.transferCode,
            status: transfer.status === 'success' ? 'success' : undefined,
        })
    } catch (err) {
        console.error('[wallet/withdraw] transfer failed:', { reference, err })
        if (!(err instanceof PaystackError)) {
            // The connection broke, so Paystack may still have the transfer.
            // Leave it 'processing': the webhook settles it (and refunds a
            // failure), so the money is never both sent and put back.
            return NextResponse.json({ success: true, reference, account_name: accountName, bank_name: bankName, balance: await currentBalance(user.id) })
        }
        await refundWithdrawal(reference, 'failed', err.message)
        return NextResponse.json({
            error: 'Withdrawals are not available right now. Your money has been returned to your wallet.',
            balance: await currentBalance(user.id),
        }, { status: 503 })
    }

    return NextResponse.json({
        success: true,
        reference,
        account_name: accountName,
        bank_name: bankName,
        balance: await currentBalance(user.id),
    })
}
