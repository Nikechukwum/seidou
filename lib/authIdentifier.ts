// ============================================================================
// EMAIL OR PHONE — one field on Sign Up and Log In, like Facebook's.
// ----------------------------------------------------------------------------
// Phone accounts have no SMS step (no paid SMS service). Supabase's Phone
// sign-in is off, so a phone account is an ordinary email + password account
// whose login email is made from the number:
//     +2348031234567  ->  2348031234567@phone.seidou.vercel.app
// That address only exists for logging in: no mail is ever sent to it
// (Supabase confirms new emails automatically) and it is never shown or used
// for payments. The real number is saved in users.phone, and the real email in
// users.email once the user gives one (the wallet asks before the first
// top-up, because Paystack needs it).
//
// Phone numbers are NOT verified, so anyone can sign up with any number.
// ============================================================================

const PHONE_LOGIN_DOMAIN = 'phone.seidou.vercel.app'

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * A Nigerian mobile number as +234XXXXXXXXXX, or null. Accepts
 * +234 803 123 4567, +234 0803 123 4567, 2348031234567 and 08031234567
 * (spaces, dashes and brackets are ignored).
 */
export function toNigerianPhone(value: string): string | null {
    const digits = value.replace(/[\s\-()]/g, '')
    const match = digits.match(/^(?:\+?2340?|0)([789][01]\d{8})$/)
    return match ? `+234${match[1]}` : null
}

/** The login email behind a phone account. */
export function phoneLoginEmail(phone: string): string {
    return `${phone.replace(/\D/g, '')}@${PHONE_LOGIN_DOMAIN}`
}

/** True for the made-up login email of a phone account (never a real inbox). */
export function isPhoneLoginEmail(email: string | null | undefined): boolean {
    return !!email && email.toLowerCase().endsWith(`@${PHONE_LOGIN_DOMAIN}`)
}

export type ParsedIdentifier =
    | { kind: 'email'; email: string; phone: null }
    | { kind: 'phone'; email: string; phone: string }
    | { kind: 'invalid'; error: string }

/** Reads the "Email or Phone Number" field. `email` is what Supabase logs in with. */
export function parseIdentifier(raw: string): ParsedIdentifier {
    const value = raw.trim()
    if (value.includes('@')) {
        return EMAIL_RE.test(value)
            ? { kind: 'email', email: value.toLowerCase(), phone: null }
            : { kind: 'invalid', error: 'Enter a valid email address' }
    }
    const phone = toNigerianPhone(value)
    return phone
        ? { kind: 'phone', email: phoneLoginEmail(phone), phone }
        : { kind: 'invalid', error: 'Enter a valid email or Nigerian phone number, e.g. +234 803 123 4567' }
}
