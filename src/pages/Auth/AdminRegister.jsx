import { Link } from 'react-router-dom'
import { AlertTriangle, ShieldCheck } from 'lucide-react'

export default function AdminRegister() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-[#EFF7F4] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-100 bg-white px-6 py-8 text-center shadow-sm sm:px-9 sm:py-10">
        <ShieldCheck size={34} strokeWidth={1.9} className="mx-auto text-slate-900" aria-hidden="true" />
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">Administrator access</h1>

        <div className="mt-6 flex gap-3 rounded-xl border border-orange-200 bg-orange-50 p-4 text-left text-sm leading-6 text-orange-900" role="status">
          <AlertTriangle size={18} className="mt-1 shrink-0" aria-hidden="true" />
          <p>Administrator accounts are provisioned through the platform's authorized internal process. Public administrator registration is unavailable.</p>
        </div>

        <Link to="/login" className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-[#0B603A] px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-[#084A2E] focus:outline-none focus:ring-4 focus:ring-emerald-100">
          Go to sign in
        </Link>
      </section>
    </main>
  )
}
