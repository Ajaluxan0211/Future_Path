import { Link, useNavigate } from 'react-router-dom'
import {
  Globe, BookOpen, GraduationCap, Building2, Award, BarChart3, ArrowRight
} from 'lucide-react'

const EXPLORE_SECTIONS = [
  {
    id: 'countries',
    icon: Globe,
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    title: 'Countries',
    desc: 'Browse active destination profiles listed on FuturePath.',
    tag: 'Active destinations',
    tagColor: 'bg-emerald-100 text-emerald-700',
    to: '/countries',
    cta: 'Browse all countries',
  },
  {
    id: 'visas',
    icon: BookOpen,
    iconBg: 'bg-blue-50',
    iconColor: 'text-blue-600',
    title: 'Visas',
    desc: 'Browse published visa guidance. Confirm current requirements with official government sources before applying.',
    tag: 'Published guidance',
    tagColor: 'bg-blue-100 text-blue-700',
    to: '/visas',
    cta: 'View visa information',
  },
  {
    id: 'courses',
    icon: GraduationCap,
    iconBg: 'bg-purple-50',
    iconColor: 'text-purple-600',
    title: 'Courses',
    desc: 'Browse published course listings currently available on FuturePath.',
    tag: 'FuturePath catalog',
    tagColor: 'bg-purple-100 text-purple-700',
    to: '/courses',
    cta: 'Find your course',
  },
  {
    id: 'universities',
    icon: Building2,
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    title: 'Universities',
    desc: 'Browse published universities currently listed on FuturePath.',
    tag: 'FuturePath catalog',
    tagColor: 'bg-amber-100 text-amber-700',
    to: '/universities',
    cta: 'Search universities',
  },
  {
    id: 'scholarships',
    icon: Award,
    iconBg: 'bg-teal-50',
    iconColor: 'text-teal-600',
    title: 'Scholarships',
    desc: 'Browse published scholarship opportunities currently listed on FuturePath.',
    tag: 'FuturePath catalog',
    tagColor: 'bg-teal-100 text-teal-700',
    to: '/scholarships',
    cta: 'Find scholarships',
  },
  {
    id: 'compare',
    icon: BarChart3,
    iconBg: 'bg-gray-100',
    iconColor: 'text-gray-600',
    title: 'Country Comparison',
    desc: 'Select up to 5 active countries and compare published FuturePath catalog listings. Counts are not nationwide totals.',
    tag: 'Catalog listings',
    tagColor: 'bg-gray-100 text-gray-600',
    to: '/compare',
    cta: 'Compare countries',
  },
]

export default function Explore() {
  const navigate = useNavigate()

  return (
    <div style={{ backgroundColor: '#F0F7F4' }} className="min-h-screen">
      <div className="max-w-5xl mx-auto px-6 py-10">

        {/* ── Page header ── */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900 mb-1">Explore</h1>
          <p className="text-sm text-gray-500">
            Everything you need to plan your journey abroad — in one place.
          </p>
        </div>

        {/* ── Quick stats bar ── */}
        {/* ── Section cards 2-column grid ── */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {EXPLORE_SECTIONS.map(sec => {
            const Icon = sec.icon
            return (
              <Link
                key={sec.id}
                to={sec.to}
                className="group rounded-2xl border border-gray-100 bg-white p-6 transition-all duration-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
              >
                {/* Icon + tag row */}
                <div className="flex items-start justify-between mb-4">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${sec.iconBg}`}>
                    <Icon size={20} className={sec.iconColor} />
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${sec.tagColor}`}>
                    {sec.tag}
                  </span>
                </div>

                {/* Title */}
                <h3 className="text-base font-bold text-gray-900 mb-2 group-hover:text-green-800 transition-colors">
                  {sec.title}
                </h3>

                {/* Description */}
                <p className="text-sm text-gray-500 leading-relaxed mb-5">
                  {sec.desc}
                </p>

                {/* CTA link */}
                <div
                  className="flex items-center gap-1 text-sm font-semibold transition-colors"
                  style={{ color: '#0D5C3A' }}
                >
                  {sec.cta}
                  <ArrowRight
                    size={14}
                    className="group-hover:translate-x-1 transition-transform duration-200"
                  />
                </div>
              </Link>
            )
          })}
        </div>

        {/* ── Bottom CTA banner ── */}
        <div
          className="mt-8 rounded-2xl p-6 flex items-center justify-between"
          style={{ backgroundColor: '#0D5C3A' }}
        >
          <div>
            <div className="text-white font-bold text-base mb-1">
              Not sure where to start?
            </div>
            <div className="text-sm" style={{ color: '#A8D5BC' }}>
              Take our 5-step eligibility checker and get personalised recommendations.
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/eligibility')}
            className="ml-6 flex min-h-11 flex-shrink-0 items-center rounded-lg bg-white px-5 py-2.5 text-sm font-bold transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            style={{ color: '#0D5C3A' }}
          >
            Check eligibility →
          </button>
        </div>

      </div>
    </div>
  )
}
