import "server-only";

// ============================================================================
// PAYSTACK TRANSFERS — sends wallet withdrawals to Nigerian bank accounts.
// ----------------------------------------------------------------------------
// Docs: https://paystack.com/docs/transfers/single-transfers
//   1. listBanks()            the banks and their codes (for the picker)
//   2. resolveAccount()       the real account name for a bank + number
//   3. createRecipient()      a transfer recipient for that account
//   4. initiateTransfer()     moves the money from the Paystack balance
//   5. webhook                transfer.success / transfer.failed /
//                             transfer.reversed (app/api/paystack/webhook)
//
// For money to really move, the Paystack account needs Transfers enabled,
// enough money in its Paystack balance, and "Confirm transfers with OTP"
// turned OFF (Settings > Preferences); otherwise transfers wait for an OTP.
// Uses PAYSTACK_SECRET_KEY, which never leaves the server.
// ============================================================================

const BASE = "https://api.paystack.co";

export class PaystackError extends Error {}

type PaystackResponse<T> = { status: boolean; message: string; data: T };

async function paystack<T>(path: string, init?: RequestInit): Promise<T> {
    const key = process.env.PAYSTACK_SECRET_KEY;
    if (!key) throw new PaystackError("Paystack is not configured.");
    const res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            ...(init?.headers ?? {}),
        },
        cache: "no-store",
    });
    let body: PaystackResponse<T> | null = null;
    try {
        body = (await res.json()) as PaystackResponse<T>;
    } catch {
        // not JSON: handled below
    }
    if (!res.ok || !body?.status) {
        throw new PaystackError(body?.message || `Paystack request failed (${res.status}).`);
    }
    return body.data;
}

export type Bank = { name: string; code: string };

let bankCache: { at: number; banks: Bank[] } | null = null;

/** Nigerian banks that accept NUBAN transfers, cached for an hour. */
export async function listBanks(): Promise<Bank[]> {
    if (bankCache && Date.now() - bankCache.at < 60 * 60 * 1000) return bankCache.banks;
    const data = await paystack<{ name: string; code: string; active: boolean; type: string }[]>(
        "/bank?country=nigeria&currency=NGN&perPage=200"
    );
    const seen = new Set<string>();
    const banks = data
        .filter((b) => b.active && b.type === "nuban" && !seen.has(b.code) && seen.add(b.code))
        .map((b) => ({ name: b.name, code: b.code }))
        .sort((a, b) => a.name.localeCompare(b.name));
    bankCache = { at: Date.now(), banks };
    return banks;
}

export async function resolveAccount(accountNumber: string, bankCode: string) {
    const data = await paystack<{ account_name: string; account_number: string }>(
        `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`
    );
    return { accountName: data.account_name };
}

export async function createRecipient(args: { name: string; accountNumber: string; bankCode: string }) {
    const data = await paystack<{ recipient_code: string }>("/transferrecipient", {
        method: "POST",
        body: JSON.stringify({
            type: "nuban",
            name: args.name,
            account_number: args.accountNumber,
            bank_code: args.bankCode,
            currency: "NGN",
        }),
    });
    return data.recipient_code;
}

/** status is 'success', 'pending', 'otp', 'failed', ... */
export async function initiateTransfer(args: { amountNaira: number; recipientCode: string; reference: string; reason: string }) {
    const data = await paystack<{ transfer_code: string; status: string }>("/transfer", {
        method: "POST",
        body: JSON.stringify({
            source: "balance",
            amount: Math.round(args.amountNaira * 100), // kobo
            recipient: args.recipientCode,
            reference: args.reference,
            reason: args.reason,
            currency: "NGN",
        }),
    });
    return { transferCode: data.transfer_code, status: data.status };
}
