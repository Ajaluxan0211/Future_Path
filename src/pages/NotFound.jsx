import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

export default function NotFound() {
  return (
    <main className="flex min-h-[65vh] items-center justify-center bg-[#F0F7F4] px-4 py-12 sm:px-8">
      <section className="w-full max-w-xl rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm sm:p-10" role="status">
        <p className="text-sm font-bold uppercase tracking-widest text-emerald-800">404 · Page not found</p>
        <h1 className="mt-3 text-2xl font-bold text-gray-900">This page is unavailable</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">The address may be incorrect, or the page may have moved.</p>
        <Link to="/" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900">
          <ArrowLeft size={15} /> Back to FuturePath
        </Link>
      </section>
    </main>
  )
}
