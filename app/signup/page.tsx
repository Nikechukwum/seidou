'use client'
import { createClient } from '@/lib/supabase/client';
import { parseIdentifier } from '@/lib/authIdentifier';
import { ExclamationCircleIcon } from '@heroicons/react/20/solid';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function SignUpPage() {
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

        if(!identifier || !password){
          setError('Please fill in the form')
          setLoading(false)
          return
        }

        const parsed = parseIdentifier(identifier)
        if (parsed.kind === 'invalid') {
          setError(parsed.error)
          setLoading(false)
          return
        }
        const phone = parsed.phone

        // A phone account signs in with a login email made from its number
        // (see lib/authIdentifier.ts) — no SMS, no paid service.
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email: parsed.email,
          password,
        });

        if (authError) {
          setLoading(false)
          return setError(phone && /already registered|already exists/i.test(authError.message)
            ? 'An account with this phone number already exists. Log in instead.'
            : authError.message);
        }

        if (authData.user) {
          const { error: profileError } = await supabase
            .from('users')
            .insert({
              id: authData.user.id,
              // A phone account has no real email yet: the wallet asks for one
              // before the first top-up (Paystack needs it).
              email: phone ? null : authData.user.email,
              phone,
              // Seidou Social renders this on every video card, comment and
              // channel header, and the column is NOT NULL.
              display_name: phone ? 'user' + phone.slice(-4) : (authData.user.email ?? 'user').split('@')[0],
            });

          if (profileError){
             setError("User created, but profile failed: " + profileError.message)
             return
            };
        }

        sessionStorage.removeItem('userNav')
        router.replace('/onboarding?from=signup')
        setLoading(false);
    }

  return (
    <div className="flex flex-col bg-white px-6 pb-20">
      
      {/* Header (no back arrow on this page; mt-6 keeps the title off the top edge) */}
      <div className="mt-6 mb-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 leading-tight">
          Create Account
        </h1>
        <p className="mt-2 text-gray-500 font-medium">
          Sign up to get started
        </p>
        {error && <p className='max-w-lg flex gap-x-1.5 items-center font-semibold mt-3 text-sm text-red-600 bg-red-50 ring-1 ring-red-600 rounded-full px-3 py-2'>
          <ExclamationCircleIcon className='size-5.5 shrink-0'/> {error}
        </p>}
      </div>

      {/* Form */}
      <form className="space-y-6 mb-8" onSubmit={(e) => handleSubmit(e)}>
        {/* Phone Field */}
        {/* <div>
          <label className="mb-2 block text-sm font-bold text-gray-900">
            Phone number
          </label>
          <input
            type="text"
            name='phone'
            placeholder="+234 9094070547"
            className="w-full rounded-full border border-gray-200 px-5 py-3 text-gray-900 placeholder:text-gray-400 outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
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
          <label className="mb-2 block text-sm font-bold text-gray-900">
            Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              name='password'
              className="w-full rounded-full border border-gray-200 px-5 py-3 pr-14 text-gray-900 outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center justify-center text-gray-400"
            >
              <span className="material-symbols-outlined">
                {showPassword ? 'visibility' : 'visibility_off'}
              </span>
            </button>
          </div>
        </div>

        {/* Sign Up Button */}
        <button
          type="submit"
          className="w-full mt-5 rounded-full bg-black py-3.5 text-center shadow-lg shadow-black/10 font-bold text-white transition-transform active:scale-[0.98]"
        >
          Sign Up
        </button>
      </form>

      {/* Footer Text */}
      <div className="mt-auto flex justify-center text-[15px]">
        <span className="text-gray-500">Already have an account?&nbsp;</span>
        <Link href={'/signin'} className="font-bold text-gray-900 hover:underline">Log in</Link>
      </div>
    </div>
  );
}