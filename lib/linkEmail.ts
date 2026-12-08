// ============================================================================
// LINK AN EMAIL to an account (used by the wallet top-up and My Details).
// ----------------------------------------------------------------------------
// Saves the email to the profile (users.email: Paystack receipts). For phone
// accounts it also asks Supabase to make it the LOGIN email, so Forgot
// Password can reach them: Supabase emails a confirmation link, and the login
// email only changes once that link is clicked. The phone number keeps working
// for Log In either way (supabase/phone_logins.sql).
// ============================================================================

import { createClient } from '@/lib/supabase/client'
import { EMAIL_RE, isPhoneLoginEmail } from '@/lib/authIdentifier'

export type LinkEmailResult =
    | { ok: true; email: string; confirmationSent: boolean }
    | { ok: false; error: string }

export async function saveAndLinkEmail(userId: string, rawEmail: string, returnPath: string): Promise<LinkEmailResult> {
    const email = rawEmail.trim().toLowerCase()
    if (!EMAIL_RE.test(email)) return { ok: false, error: 'Enter a valid email address.' }

    const supabase = createClient()
    const { error } = await supabase.from('users').update({ email }).eq('id', userId)
    if (error) return { ok: false, error: error.message || 'Could not save your email. Please try again.' }

    const { data: { user } } = await supabase.auth.getUser()
    if (!isPhoneLoginEmail(user?.email)) return { ok: true, email, confirmationSent: false }

    const { error: linkError } = await supabase.auth.updateUser(
        { email },
        { emailRedirectTo: `${window.location.origin}${returnPath}` },
    )
    if (linkError) {
        console.error('[linkEmail] confirmation email failed:', linkError.message)
        // "already registered": another account logs in with this email.
        if (/already|registered|exists/i.test(linkError.message)) {
            return { ok: false, error: 'This email is already used by another Seidou account.' }
        }
        return { ok: true, email, confirmationSent: false }
    }
    return { ok: true, email, confirmationSent: true }
}

/** Where the account's login email stands, read from the auth session. */
export type EmailLinkStatus =
    | { kind: 'set'; email: string }     // a real login email (email account, or confirmed link)
    | { kind: 'pending'; email: string } // phone account: confirmation link sent, not clicked yet
    | { kind: 'none' }                   // phone account with no confirmed email

export async function getEmailLinkStatus(): Promise<EmailLinkStatus> {
    const { data: { user } } = await createClient().auth.getUser()
    if (user?.email && !isPhoneLoginEmail(user.email)) return { kind: 'set', email: user.email }
    return user?.new_email ? { kind: 'pending', email: user.new_email } : { kind: 'none' }
}
