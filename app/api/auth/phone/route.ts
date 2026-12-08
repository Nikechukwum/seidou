import { NextRequest, NextResponse } from 'next/server'
import { sql } from 'drizzle-orm'
import { db } from '@/social/db'
import { createClient } from '@/lib/supabase/server'
import { isPhoneLoginEmail, phoneLoginEmail, toNigerianPhone } from '@/lib/authIdentifier'

// ============================================================================
// PHONE ACCOUNTS — Log In and Forgot Password by phone number.
// ----------------------------------------------------------------------------
// A phone account's login email starts as one made from the number, and
// becomes the user's real email once they link and confirm one (wallet ->
// "Add your email"). public.phone_logins (supabase/phone_logins.sql) remembers
// which account each number belongs to, so the number keeps working.
//
// This runs on the server so the login email is never sent to the browser:
// otherwise anyone could type phone numbers and collect people's emails.
//
//   POST { action: 'login', phone, password }  signs in (sets the session cookie)
//   POST { action: 'forgot', phone }           emails a reset link if the
//                                              account has a confirmed email
// ============================================================================

/** The current login email of the account that signed up with `phone`. */
async function loginEmailFor(phone: string): Promise<string> {
    try {
        const rows = await db.execute<{ email: string | null }>(sql`
            select au.email
              from public.phone_logins p
              join auth.users au on au.id = p.user_id
             where p.phone = ${phone}
             limit 1
        `)
        const email = rows[0]?.email
        if (email) return email
    } catch (err) {
        // Table not created yet (phone_logins.sql not run): fall back below.
        console.error('[auth/phone] lookup failed:', err)
    }
    return phoneLoginEmail(phone)
}

export async function POST(request: NextRequest) {
    let body: { action?: unknown; phone?: unknown; password?: unknown }
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    }

    const phone = toNigerianPhone(String(body.phone ?? ''))
    if (!phone) {
        return NextResponse.json({ error: 'Enter a valid Nigerian phone number, e.g. +234 803 123 4567' }, { status: 400 })
    }

    const supabase = await createClient()
    const email = await loginEmailFor(phone)

    if (body.action === 'login') {
        const password = String(body.password ?? '')
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) {
            const wrong = /invalid login credentials/i.test(error.message)
            return NextResponse.json(
                { error: wrong ? 'Wrong phone number or password.' : error.message },
                { status: wrong ? 401 : 400 },
            )
        }
        return NextResponse.json({ ok: true })
    }

    if (body.action === 'forgot') {
        // Only a real, confirmed email can receive the link. The answer is the
        // same either way, so this cannot be used to probe accounts.
        if (!isPhoneLoginEmail(email)) {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: `${request.nextUrl.origin}/reset-password`,
            })
            if (error && /rate limit|too many/i.test(error.message)) {
                return NextResponse.json({ error: 'Too many reset emails were requested. Please wait a few minutes and try again.' }, { status: 429 })
            }
            if (error) console.error('[auth/phone] reset email failed:', error.message)
        }
        return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
