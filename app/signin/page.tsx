'use client'
import { createClient } from '@/lib/supabase/client';
import { parseIdentifier } from '@/lib/authIdentifier';
import { ExclamationCircleIcon } from '@heroicons/react/20/solid';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

async function phoneLogin(phone: string, password: string): Promise<{ error: { message: string } | null }> {
  try {
    const res = await fetch('/api/auth/phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', phone, password }),
    })
    const data = await res.json()
    return { error: res.ok ? null : { message: data.error || 'Could not log in. Please try again.' } }
  } catch {
    return { error: { message: 'Something went wrong. Please try again.' } }
  }
}

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()
  const supabase = createClient()

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
      e.preventDefault();
      setLoading(true);

      const formData = new FormData(e.currentTarget);
      const identifier = String(formData.get('identifier') ?? '').trim();
      const password = formData.get('password') as string;

      if (!identifier) {
        setError('Missing email or phone number')
        setLoading(false)
        return
      }
      const parsed = parseIdentifier(identifier);

      if (parsed.kind === 'invalid') {
        setError(parsed.error)
        setLoading(false)
        return
      }

      // Phone numbers sign in on the server, which knows the account's current
      // login email (see app/api/auth/phone/route.ts). Email signs in directly.
      const { error } = parsed.kind === 'phone'
        ? await phoneLogin(parsed.phone, password)
        : await supabase.auth.signInWithPassword({ email: parsed.email, password })

      if (error) {
        setError(error.message)
      } else {
        // Onboarding is only for new accounts (see signup). Return to the page
        // that sent the user here — useAuth and the social pages save it as a
        // plain path — or home. The explore pages store a JSON list under the
        // same key, which the startsWith('/') check skips.
        const savedPath = sessionStorage.getItem('userNav')
        sessionStorage.removeItem('userNav')
        const returnTo =
          savedPath?.startsWith('/') && !/^\/(signin|signup|onboarding)\b/.test(savedPath)
            ? savedPath
            : '/'
        router.replace(returnTo)
      }
      setLoading(false);
  }

  return (
    <div className="flex flex-col bg-white px-6 pb-20">
      
      {/* Header (no back arrow on this page; mt-6 keeps the title off the top edge) */}
      <div className="mt-6 mb-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 leading-tight">
          Welcome back
        </h1>
        <p className="mt-2 text-gray-500 font-medium">
          Please enter your details to log in.
        </p>
        {error && <p className='max-w-lg flex gap-x-1.5 items-center font-semibold mt-3 text-sm text-red-600 bg-red-50 ring-1 ring-red-600 rounded-full px-3 py-2'>
          <ExclamationCircleIcon className='size-5.5 shrink-0'/> {error}
        </p>}
      </div>

      {/* Form */}
      <form className="space-y-6 mb-8" onSubmit={(e) => handleSubmit(e)}>
        {/* Phone Field */}
        {/* <div>
          <label className="mb-2 block text-sm font-bold text-gray-700">
            Phone number
          </label>
          <input
            type="text"
            name='phone'
            placeholder="+234 9094070547"
            className="w-full rounded-full border border-gray-200 bg-white px-5 py-3 text-gray-900 placeholder:text-gray-400 outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
          />
        </div> */}

        {/* Email or Phone Number Field */}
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

        {/* Password Field */}
        <div>
          <label className="mb-2 block text-sm font-bold text-gray-700">
            Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              name='password'
              className="w-full rounded-full border border-gray-200 bg-white px-5 py-3 pr-14 text-gray-900 outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center justify-center text-gray-400"
            >
              <span className="material-symbols-outlined text-[22px]!">
                {showPassword ? 'visibility' : 'visibility_off'}
              </span>
            </button>
          </div>

          {/* Forgot Password Link */}
          <div className="mt-3 flex justify-end">
            <Link href={'/forgot-password'} className="text-sm font-bold text-gray-800 hover:underline">
              Forgot Password?
            </Link>
          </div>
        </div>

        {/* Log In Button */}
        <button
          type="submit"
          className="w-full rounded-full bg-black py-3.5 text-center font-bold text-white shadow-lg shadow-black/10 transition-transform active:scale-[0.98]"
        >
          Log in
        </button>
      </form>

      {/* Footer Text */}
      <div className="mt-auto flex justify-center text-[15px]">
        <span className="text-gray-400">Don't have an account?&nbsp;</span>
        <Link href={'/signup'} className="font-bold text-gray-900 hover:underline">Sign up</Link>
      </div>
    </div>
  );
}