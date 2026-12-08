'use client'
import { createClient } from '@/lib/supabase/client';
import { ExclamationCircleIcon } from '@heroicons/react/20/solid';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

// ============================================================================
// RESET PASSWORD — step 2 of 2, opened from the emailed link. Supabase signs
// the user in from the link (the ?code= in the address is exchanged when the
// client starts), then the new password is saved on that session.
// ============================================================================

const MIN_PASSWORD = 6 // Supabase's minimum

export default function ResetPasswordPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [ready, setReady] = useState<'checking' | 'ok' | 'invalid'>('checking')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // getSession waits for the client to finish reading the link.
    void supabase.auth.getSession().then(({ data }) => setReady(data.session ? 'ok' : 'invalid'))
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) setReady('ok')
    })
    return () => sub.subscription.unsubscribe()
  }, [supabase])

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget)
    const password = String(form.get('password') ?? '')
    const confirm = String(form.get('confirm') ?? '')

    if (password.length < MIN_PASSWORD) return setError(`Your password must be at least ${MIN_PASSWORD} characters`)
    if (password !== confirm) return setError('The passwords do not match')

    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)
    if (error) {
      return setError(/different from the old/i.test(error.message)
        ? 'Choose a password different from your old one'
        : error.message)
    }
    router.replace('/')
  }

  const inputClass = "w-full rounded-full border border-gray-200 bg-white px-5 py-3 pr-14 text-gray-900 outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"

  return (
    <div className="flex flex-col bg-white px-6 pb-20">
      <div className="mt-6 mb-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 leading-tight">
          Create a new password
        </h1>
        <p className="mt-2 text-gray-500 font-medium">
          {ready === 'invalid'
            ? 'This reset link has expired or was opened on a different device.'
            : 'Choose a new password for your account.'}
        </p>
        {error && <p className='max-w-lg flex gap-x-1.5 items-center font-semibold mt-3 text-sm text-red-600 bg-red-50 ring-1 ring-red-600 rounded-3xl px-3 py-2'>
          <ExclamationCircleIcon className='size-5.5 shrink-0'/> {error}
        </p>}
      </div>

      {ready === 'invalid' ? (
        <Link
          href="/forgot-password"
          className="w-full rounded-full bg-black py-3.5 text-center font-bold text-white shadow-lg shadow-black/10"
        >
          Send a new link
        </Link>
      ) : (
        <form className="space-y-6 mb-8" onSubmit={(e) => handleSubmit(e)}>
          {(['password', 'confirm'] as const).map((name) => (
            <div key={name}>
              <label className="mb-2 block text-sm font-bold text-gray-700">
                {name === 'password' ? 'New Password' : 'Confirm Password'}
              </label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} name={name} autoComplete="new-password" className={inputClass} />
                {name === 'password' && (
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center justify-center text-gray-400"
                  >
                    <span className="material-symbols-outlined text-[22px]!">
                      {showPassword ? 'visibility' : 'visibility_off'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ))}

          <button
            type="submit"
            disabled={loading || ready !== 'ok'}
            className="w-full rounded-full bg-black py-3.5 text-center font-bold text-white shadow-lg shadow-black/10 transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {ready === 'checking' ? 'Checking link...' : loading ? 'Saving...' : 'Save new password'}
          </button>
        </form>
      )}
    </div>
  );
}
