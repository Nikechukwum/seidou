'use client'
import { createClient } from '@/lib/supabase/client';
import { parseIdentifier } from '@/lib/authIdentifier';
import { CheckCircleIcon, ExclamationCircleIcon } from '@heroicons/react/20/solid';
import Link from 'next/link';
import { useState } from 'react';

// ============================================================================
// FORGOT PASSWORD — step 1 of 2. Supabase emails a reset link that opens
// /reset-password, where the new password is set.
// Phone numbers go through the server (app/api/auth/phone/route.ts): the link
// is sent to the email the account linked and confirmed, if it has one.
// ============================================================================

export default function ForgotPasswordPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('')

    const identifier = String(new FormData(e.currentTarget).get('identifier') ?? '').trim();
    if (!identifier) return setError('Missing email or phone number')

    const parsed = parseIdentifier(identifier)
    if (parsed.kind === 'invalid') return setError(parsed.error)

    setLoading(true)
    let message = ''
    if (parsed.kind === 'phone') {
      try {
        const res = await fetch('/api/auth/phone', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'forgot', phone: parsed.phone }),
        })
        if (!res.ok) message = (await res.json()).error || 'Could not send the reset link. Please try again.'
      } catch {
        message = 'Something went wrong. Please try again.'
      }
    } else {
      const { error } = await createClient().auth.resetPasswordForEmail(parsed.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error) {
        message = /rate limit|too many/i.test(error.message)
          ? 'Too many reset emails were requested. Please wait a few minutes and try again.'
          : error.message
      }
    }
    setLoading(false)
    if (message) return setError(message)

    // Same answer whether or not an account exists, so this page cannot be used
    // to find out who has an account.
    setSentTo(parsed.kind === 'phone' ? `${parsed.phone}` : parsed.email)
  }

  return (
    <div className="flex flex-col bg-white px-6 pb-20">
      <div className="mt-6 mb-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 leading-tight">
          Forgot password
        </h1>
        <p className="mt-2 text-gray-500 font-medium">
          Enter your email or phone number and we&apos;ll email you a link to create a new password.
        </p>
        {error && <p className='max-w-lg flex gap-x-1.5 items-center font-semibold mt-3 text-sm text-red-600 bg-red-50 ring-1 ring-red-600 rounded-3xl px-3 py-2'>
          <ExclamationCircleIcon className='size-5.5 shrink-0'/> {error}
        </p>}
        {sentTo && <p className='max-w-lg flex gap-x-1.5 items-center font-semibold mt-3 text-sm text-green-700 bg-green-50 ring-1 ring-green-600 rounded-3xl px-3 py-2'>
          <CheckCircleIcon className='size-5.5 shrink-0'/> {sentTo.startsWith('+')
            ? `If ${sentTo} has a confirmed email linked, a reset link has been sent to that email. Open it on this device.`
            : `If an account exists for ${sentTo}, a reset link is on its way. Open it on this device.`}
        </p>}
      </div>

      <form className="space-y-6 mb-8" onSubmit={(e) => handleSubmit(e)}>
        <div>
          <label className="mb-2 block text-sm font-bold text-gray-700">
            Email or Phone Number
          </label>
          <input
            type="text"
            name='identifier'
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Email or +234 800 000 0000"
            className="w-full rounded-full border border-gray-200 bg-white px-5 py-3 text-gray-900 placeholder:text-gray-400 outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-full bg-black py-3.5 text-center font-bold text-white shadow-lg shadow-black/10 transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          {loading ? 'Sending...' : sentTo ? 'Send again' : 'Send reset link'}
        </button>
      </form>

      <div className="mt-auto flex justify-center text-[15px]">
        <span className="text-gray-400">Remembered it?&nbsp;</span>
        <Link href={'/signin'} className="font-bold text-gray-900 hover:underline">Log in</Link>
      </div>
    </div>
  );
}
