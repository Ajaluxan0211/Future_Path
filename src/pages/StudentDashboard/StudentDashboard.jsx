import {
  ArrowRight,
  Award,
  BookOpen,
  Compass,
  Globe2,
  GraduationCap,
  HelpCircle,
  MessageSquareText,
  Plane,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import useAuth from '../../auth/useAuth'

const QUICK_LINKS = [
  {
    label: 'Explore countries',
    description: 'Compare available study destinations and country information.',
    to: '/countries',
    icon: Globe2,
    accent: 'bg-emerald-50 text-emerald-700',
  },
  {
    label: 'Browse universities',
    description: 'Review published university profiles and available study options.',
    to: '/universities',
    icon: GraduationCap,
    accent: 'bg-blue-50 text-blue-700',
  },
  {
    label: 'Find courses',
    description: 'Search course listings and open a course for its available information.',
    to: '/courses',
    icon: BookOpen,
    accent: 'bg-violet-50 text-violet-700',
  },
  {
    label: 'Explore scholarships',
    description: 'See published opportunities and any provider application guidance.',
    to: '/scholarships',
    icon: Award,
    accent: 'bg-amber-50 text-amber-700',
  },
  {
    label: 'Visa information',
    description: 'Review visa information available for supported destinations.',
    to: '/visas',
    icon: Plane,
    accent: 'bg-cyan-50 text-cyan-700',
  },
  {
    label: 'Approved agencies',
    description: 'Browse agency profiles currently available in the directory.',
    to: '/agencies',
    icon: Users,
    accent: 'bg-rose-50 text-rose-700',
  },
  {
    label: 'My enquiries',
    description: 'Review the enquiries submitted from your signed-in account.',
    to: '/student/enquiries',
    icon: MessageSquareText,
    accent: 'bg-teal-50 text-teal-700',
  },
  {
    label: 'Eligibility checker',
    description: 'Use the preliminary checker for general planning guidance.',
    to: '/eligibility',
    icon: HelpCircle,
    accent: 'bg-indigo-50 text-indigo-700',
  },
]

export default function StudentDashboard() {
  const { user } = useAuth()
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'student'

  return (
    <main className="space-y-6" aria-labelledby="student-dashboard-title">
      <section className="overflow-hidden rounded-2xl bg-[#075C36] px-5 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold text-emerald-100">Your FuturePath</p>
          <h1 id="student-dashboard-title" className="mt-2 break-words text-2xl font-extrabold tracking-tight sm:text-3xl">
            Welcome, {firstName}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-emerald-50 sm:text-base">
            Explore study destinations, programs and published opportunities. Information and application guidance are provided on the relevant catalog pages.
          </p>
          <Link
            to="/countries"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#075C36] transition hover:bg-emerald-50"
          >
            Start exploring <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="account-information-title">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#075C36]">
            <Compass size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="account-information-title" className="text-base font-bold text-slate-900">Account information</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Name</dt>
                <dd className="mt-1 break-words font-medium text-slate-700">{user?.name || 'Name unavailable'}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Email</dt>
                <dd className="mt-1 break-all font-medium text-slate-700">{user?.email || 'Email unavailable'}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section aria-labelledby="quick-access-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="quick-access-title" className="text-lg font-extrabold text-slate-900">Explore FuturePath</h2>
            <p className="mt-1 text-sm text-slate-500">Open a section to browse its current information.</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {QUICK_LINKS.map(({ label, description, to, icon: Icon, accent }) => (
            <Link
              key={to}
              to={to}
              className="group flex min-w-0 items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${accent}`}>
                <Icon size={21} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 font-bold text-slate-900 group-hover:text-[#075C36]">
                  <span>{label}</span>
                  <ArrowRight size={16} className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#075C36]" />
                </span>
                <span className="mt-2 block text-sm leading-5 text-slate-500">{description}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-5 sm:p-6" aria-labelledby="application-guidance-title">
        <h2 id="application-guidance-title" className="text-base font-bold text-slate-900">Application guidance</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          FuturePath provides information and links to provider instructions. Open a course or scholarship listing to review the guidance available for that specific opportunity; applications are completed according to the provider’s instructions.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link to="/courses" className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3.5 py-2 text-sm font-semibold text-[#075C36] hover:bg-emerald-50">
            Course guidance <ArrowRight size={15} />
          </Link>
          <Link to="/scholarships" className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3.5 py-2 text-sm font-semibold text-[#075C36] hover:bg-emerald-50">
            Scholarship guidance <ArrowRight size={15} />
          </Link>
        </div>
      </section>
    </main>
  )
}
