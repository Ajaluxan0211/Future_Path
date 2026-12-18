import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  MapPin,
  Phone,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import AgencyReviews from './AgencyReviews'
import { getPublicAgency } from '../Agencies/agencyApi'

function asArray(value) {
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' && item.trim())
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.filter((item) => typeof item === 'string' && item.trim())
  } catch {
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }
  return []
}

function websiteUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const input = value.trim()
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : ''
  } catch {
    return ''
  }
}

function LoadingState() {
  return (
    <main className="min-h-[60vh] bg-[#f3f8f5] px-5 py-10 sm:px-8">
      <div className="mx-auto max-w-7xl animate-pulse">
        <div className="mb-5 h-4 w-36 rounded bg-gray-200" />
        <div className="rounded-3xl bg-emerald-900 p-8 sm:p-12">
          <div className="mb-5 h-5 w-40 rounded bg-white/20" />
          <div className="mb-4 h-10 w-2/3 rounded bg-white/20" />
          <div className="h-5 w-1/3 rounded bg-white/10" />
        </div>
        <div className="mt-6 h-48 rounded-3xl bg-white" />
      </div>
    </main>
  )
}

function UnavailableState({ notFound, message, onRetry }) {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center bg-[#f3f8f5] px-5 text-center">
      <Building2 size={42} className="text-gray-400" />
      <h1 className="mt-4 text-2xl font-bold">{notFound ? 'Agency unavailable' : 'Agency profile could not be loaded'}</h1>
      <p className="mt-2 max-w-lg text-sm leading-6 text-gray-500">{message}</p>
      {!notFound && <button type="button" onClick={onRetry} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900"><RotateCcw size={16} />Retry</button>}
      <Link to="/agencies" className="mt-4 rounded-xl border border-gray-200 bg-white px-5 py-3 font-semibold text-emerald-800 hover:bg-emerald-50">Back to agencies</Link>
    </main>
  )
}

export default function AgencyProfile() {
  const { id } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [activeService, setActiveService] = useState('')
  const [request, setRequest] = useState({ id: '', attempt: -1, loading: true, agency: null, error: null })

  useEffect(() => {
    const controller = new AbortController()

    async function loadAgency() {
      try {
        const agency = await getPublicAgency(id, { signal: controller.signal })
        if (!controller.signal.aborted) setRequest({ id, attempt, loading: false, agency, error: null })
      } catch (error) {
        if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setRequest({ id, attempt, loading: false, agency: null, error })
        }
      }
    }

    void loadAgency()
    return () => controller.abort()
  }, [attempt, id])

  const isCurrentRequest = request.id === id && request.attempt === attempt
  if (!isCurrentRequest || request.loading) return <LoadingState />
  if (request.error || !request.agency) {
    const notFound = request.error?.status === 404 || (!request.error && !request.agency)
    return <UnavailableState notFound={notFound} message={notFound ? 'This agency is not currently approved or publicly listed.' : request.error?.message} onRetry={() => setAttempt((value) => value + 1)} />
  }

  const agency = request.agency
  const name = agency.name || 'Agency'
  const address = [agency.address, agency.country].filter(Boolean).filter((value, index, array) => array.indexOf(value) === index).join(', ')
  const services = asArray(agency.services)
  const countries = asArray(agency.operatingCountries)
  const website = websiteUrl(agency.website)
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('')

  return (
    <div className="min-h-screen overflow-hidden bg-[#f3f8f5] text-gray-900">
      <div className="border-b border-gray-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-4 text-sm sm:px-8">
          <Link to="/agencies" className="inline-flex items-center gap-2 text-gray-500 hover:text-emerald-800"><ArrowLeft size={15} />Agencies</Link>
          <span className="text-gray-300">/</span>
          <span className="truncate font-semibold">{name}</span>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-800 to-emerald-600 text-white shadow-xl">
          <div className="pointer-events-none absolute -right-12 -top-20 h-72 w-72 rounded-full border border-white/15" />
          <div className="relative p-6 sm:p-10 lg:p-12">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-200"><ShieldCheck size={15} />Admin-approved agency</div>
            <div className="mt-7 flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-start gap-5">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-2xl font-bold backdrop-blur sm:h-24 sm:w-24">{initials || <Building2 size={32} />}</div>
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold"><CheckCircle2 size={14} />Approved listing</span>
                  <h1 className="mt-4 break-words text-3xl font-bold sm:text-4xl lg:text-5xl">{name}</h1>
                  {address && <p className="mt-3 flex items-start gap-2 text-sm text-emerald-50 sm:text-base"><MapPin size={18} className="mt-0.5 shrink-0" />{address}</p>}
                  {agency.description && <p className="mt-4 max-w-2xl whitespace-pre-line break-words text-sm leading-7 text-emerald-50/90">{agency.description}</p>}
                </div>
              </div>

              <div className="flex w-full flex-col gap-3 lg:w-60 lg:shrink-0">
                <Link to={`/agencies/${encodeURIComponent(agency.id)}/contact`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3.5 font-bold text-emerald-900 transition hover:-translate-y-0.5 hover:bg-emerald-50">Contact this agency <ArrowRight size={17} /></Link>
                {agency.phone && <a href={`tel:${agency.phone}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-3.5 font-semibold text-white transition hover:bg-white/20"><Phone size={16} />Call agency</a>}
                {website && <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 py-2 text-sm text-emerald-50 hover:text-white">Visit website <ExternalLink size={14} /></a>}
              </div>
            </div>

            <div className="mt-9 grid grid-cols-1 gap-3 border-t border-white/15 pt-6 sm:grid-cols-3">
              {[
                { icon: ShieldCheck, label: 'Listing status', value: 'Admin approved' },
                { icon: BriefcaseBusiness, label: 'Listed services', value: String(services.length) },
                { icon: Globe, label: 'Operating countries', value: String(countries.length) },
              ].map((item) => {
                const Icon = item.icon
                return <div key={item.label} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur"><div className="rounded-xl bg-white/15 p-3"><Icon size={21} /></div><div><p className="text-xs text-emerald-100">{item.label}</p><p className="mt-1 font-bold">{item.value}</p></div></div>
              })}
            </div>
          </div>
        </section>

        <div className="mt-7 grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="mb-6 flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-800"><BriefcaseBusiness size={22} /></div><div><h2 className="text-xl font-bold">Services listed</h2><p className="mt-1 text-sm text-gray-500">Services supplied in the approved agency profile.</p></div></div>
              {services.length ? <div className="grid gap-3 sm:grid-cols-2">{services.map((service) => <button key={service} type="button" aria-pressed={activeService === service} onClick={() => setActiveService(activeService === service ? '' : service)} className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${activeService === service ? 'border-emerald-400 bg-emerald-50' : 'border-gray-100 bg-gray-50 hover:border-emerald-200'}`}><CheckCircle2 size={20} className="shrink-0 text-emerald-700" /><span className="flex-1 break-words text-sm font-semibold">{service}</span><ArrowRight size={15} className="shrink-0 text-gray-400" /></button>)}</div> : <p className="text-sm text-gray-500">No services are listed.</p>}
              {activeService && <div className="mt-5 flex flex-col justify-between gap-3 rounded-2xl bg-emerald-50 p-4 sm:flex-row sm:items-center"><p className="text-sm text-emerald-950">Ask about <strong>{activeService}</strong>.</p><Link to={`/agencies/${encodeURIComponent(agency.id)}/contact?service=${encodeURIComponent(activeService)}`} className="rounded-xl bg-emerald-800 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-emerald-900">Enquire now</Link></div>}
            </section>

            <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="mb-6 flex items-center gap-3"><div className="rounded-xl bg-sky-50 p-3 text-sky-800"><Globe size={22} /></div><div><h2 className="text-xl font-bold">Operating countries</h2><p className="mt-1 text-sm text-gray-500">Countries listed in this agency profile.</p></div></div>
              {countries.length ? <div className="flex flex-wrap gap-3">{countries.map((country) => <span key={country} className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700"><Globe size={14} className="mr-2 inline text-emerald-700" />{country}</span>)}</div> : <p className="text-sm text-gray-500">No operating countries are listed.</p>}
            </section>

            <AgencyReviews agencyId={agency.id} />
          </div>

          <aside className="space-y-5 lg:sticky lg:top-6">
            <section className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm">
              <div className="bg-gradient-to-br from-emerald-950 to-emerald-700 p-6 text-white"><p className="text-xs font-bold uppercase tracking-widest text-emerald-200">Get in touch</p><h2 className="mt-3 text-2xl font-bold">Contact this agency</h2><p className="mt-2 text-sm leading-6 text-emerald-100">Send an enquiry about the services listed in this profile.</p></div>
              <div className="space-y-5 p-6">
                {address && <div className="flex gap-3"><MapPin size={19} className="mt-1 shrink-0 text-emerald-800" /><div><p className="text-xs text-gray-500">Location</p><p className="mt-1 text-sm font-medium">{address}</p></div></div>}
                {agency.phone && <div className="flex gap-3"><Phone size={19} className="mt-1 shrink-0 text-emerald-800" /><div><p className="text-xs text-gray-500">Phone</p><a href={`tel:${agency.phone}`} className="mt-1 block text-sm font-medium hover:text-emerald-800">{agency.phone}</a></div></div>}
                {website && <div className="flex gap-3"><Globe size={19} className="mt-1 shrink-0 text-emerald-800" /><div className="min-w-0"><p className="text-xs text-gray-500">Website</p><a href={website} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-sm font-medium text-emerald-800 underline">{agency.website}</a></div></div>}
                <Link to={`/agencies/${encodeURIComponent(agency.id)}/contact`} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900">Send an enquiry <ArrowRight size={16} /></Link>
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
