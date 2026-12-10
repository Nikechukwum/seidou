import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/social/db";

/**
 * Puts a withdrawal's amount back on the user's balance and marks it
 * failed/reversed. Safe to call more than once (from the withdraw route and
 * from the Paystack webhook): only a row that has not been refunded yet and
 * is not 'success' is refunded.
 */
export async function refundWithdrawal(reference: string, status: "failed" | "reversed", reason: string) {
    await db.transaction(async (tx) => {
        const rows = await tx.execute<{ user_id: string; amount: string }>(sql`
            update public.withdrawals
               set status = ${status}, failure_reason = ${reason},
                   refunded_at = now(), updated_at = now()
             where reference = ${reference}
               and refunded_at is null
               and status <> 'success'
         returning user_id, amount
        `);
        const row = rows[0];
        if (!row) return;
        await tx.execute(sql`
            update public.users
               set cash_balance = cash_balance + ${row.amount}::numeric
             where id = ${row.user_id}
        `);
    });
}

export async function markWithdrawal(reference: string, fields: { status?: string; transferCode?: string }) {
    await db.execute(sql`
        update public.withdrawals
           set status = coalesce(${fields.status ?? null}, status),
               transfer_code = coalesce(${fields.transferCode ?? null}, transfer_code),
               updated_at = now()
         where reference = ${reference}
           and refunded_at is null
    `);
}

export async function currentBalance(userId: string): Promise<number> {
    const rows = await db.execute<{ cash_balance: string | null }>(sql`
        select cash_balance from public.users where id = ${userId}
    `);
    return Number(rows[0]?.cash_balance ?? 0);
}
