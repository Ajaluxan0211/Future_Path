
import { Link } from 'react-router-dom'
import { ArrowLeft, Mail } from 'lucide-react'

export default function ForgotPassword() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-10">
        <Link to="/login" className="inline-flex items-center gap-2 text-sm text-[#075C36] hover:underline">
          <ArrowLeft size={16} />
          Back to login
        </Link>

        <div className="mt-8 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-[#075C36]">
          <Mail size={23} />
        </div>

        <h1 className="mt-5 text-2xl font-bold text-slate-900">
          Forgot password?
        </h1>

        <p className="mt-2 text-sm leading-6 text-slate-500">
          Secure password recovery is not available yet. This page will not collect your email or send a reset message.
        </p>
        <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900" role="status">
          No reset request has been submitted and no reset email has been sent. Return to sign in when ready.
        </p>
      </section>
    </main>
  )
}
