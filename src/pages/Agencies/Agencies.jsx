import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Globe,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { getPublicAgencies } from './agencyApi'

const EMPTY_AGENCIES = []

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

function AgencySkeleton() {
  return (
    <div className="animate-pulse rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 h-6 w-1/2 rounded bg-slate-200" />
      <div className="mb-3 h-4 w-1/3 rounded bg-slate-100" />
      <div className="mb-2 h-4 w-full rounded bg-slate-100" />
      <div className="mb-5 h-4 w-4/5 rounded bg-slate-100" />
      <div className="h-10 w-36 rounded-xl bg-slate-200" />
    </div>
  )
}

export default function Agencies() {
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ attempt: -1, loading: true, agencies: [], error: '' })
  const [searchText, setSearchText] = useState('')
  const [country, setCountry] = useState('')
  const [service, setService] = useState('')
  const [filters, setFilters] = useState({ searchText: '', country: '', service: '' })

  useEffect(() => {
    const controller = new AbortController()

    async function loadAgencies() {
      try {
        const agencies = await getPublicAgencies({ signal: controller.signal })
        if (!controller.signal.aborted) {
          setRequest({
            attempt,
            loading: false,
            agencies: agencies
              .filter((agency) => String(agency.verificationStatus).toUpperCase() === 'APPROVED')
              .map((agency) => ({
                ...agency,
                services: asArray(agency.services),
                operatingCountries: asArray(agency.operatingCountries),
              })),
            error: '',
          })
        }
      } catch (error) {
        if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setRequest({ attempt, loading: false, agencies: [], error: error.message })
        }
      }
    }

    void loadAgencies()
    return () => controller.abort()
  }, [attempt])

  const isCurrentRequest = request.attempt === attempt
  const loading = !isCurrentRequest || request.loading
  const agencies = isCurrentRequest ? request.agencies : EMPTY_AGENCIES
  const error = isCurrentRequest ? request.error : ''

  const countries = useMemo(() => [...new Set(agencies.flatMap((agency) => [
    agency.country,
    ...agency.operatingCountries,
  ]).filter((value) => typeof value === 'string' && value.trim()))].sort((a, b) => a.localeCompare(b)), [agencies])
  const services = useMemo(() => [...new Set(agencies.flatMap((agency) => agency.services))].sort((a, b) => a.localeCompare(b)), [agencies])

  const filteredAgencies = useMemo(() => {
    const query = filters.searchText.trim().toLocaleLowerCase()
    const selectedCountry = filters.country.toLocaleLowerCase()
    const selectedService = filters.service.toLocaleLowerCase()

    return agencies.filter((agency) => {
      const searchable = [agency.name, agency.description, agency.country, ...agency.services, ...agency.operatingCountries]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
      const matchesQuery = !query || searchable.includes(query)
      const matchesCountry = !selectedCountry
        || String(agency.country || '').toLocaleLowerCase() === selectedCountry
        || agency.operatingCountries.some((item) => item.toLocaleLowerCase() === selectedCountry)
      const matchesService = !selectedService
        || agency.services.some((item) => item.toLocaleLowerCase() === selectedService)
      return matchesQuery && matchesCountry && matchesService
    })
  }, [agencies, filters])

  function applyFilters(event) {
    event.preventDefault()
    setFilters({ searchText, country, service })
  }

  function clearFilters() {
    setSearchText('')
    setCountry('')
    setService('')
    setFilters({ searchText: '', country: '', service: '' })
  }

  const hasFilters = Boolean(filters.searchText || filters.country || filters.service)

  return (
    <main className="min-h-screen bg-[#f1f7f4] text-slate-900">
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-700">
        <div className="pointer-events-none absolute -right-20 -top-32 h-96 w-96 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -bottom-40 left-1/3 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-white/10 px-4 py-2 text-sm font-medium text-emerald-100">
            <ShieldCheck size={17} /> Approved agency directory
          </div>
          <h1 className="mt-6 max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Find an agency for your future.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-emerald-100 sm:text-lg">
            Explore approved agencies and the services and countries they list.
          </p>
          <div className="mt-7 flex flex-wrap gap-3 text-sm text-white">
            <span className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2"><ShieldCheck size={16} />Admin-approved listings</span>
            <span className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2"><BriefcaseBusiness size={16} />Published agency services</span>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        <form onSubmit={applyFilters} className="grid gap-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-end">
          <div>
            <label htmlFor="agency-search" className="mb-2 block text-xs font-bold uppercase tracking-widest text-slate-500">Search agencies</label>
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 focus-within:border-emerald-600 focus-within:ring-4 focus-within:ring-emerald-50">
              <Search size={18} className="shrink-0 text-slate-400" />
              <input id="agency-search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Name, service, or country..." className="min-w-0 w-full py-3 outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1" />
            </div>
          </div>

          <div>
            <label htmlFor="agency-country" className="mb-2 block text-xs font-bold uppercase tracking-widest text-slate-500">Country</label>
            <select id="agency-country" value={country} onChange={(event) => setCountry(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 outline-none focus:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1">
              <option value="">All countries</option>
              {countries.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="agency-service" className="mb-2 block text-xs font-bold uppercase tracking-widest text-slate-500">Service</label>
            <select id="agency-service" value={service} onChange={(event) => setService(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 outline-none focus:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1">
              <option value="">All services</option>
              {services.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>

          <div className="flex gap-2">
            <button type="submit" className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white transition hover:bg-emerald-900"><SlidersHorizontal size={17} />Apply filters</button>
            <button type="button" onClick={clearFilters} title="Clear filters" aria-label="Clear filters" className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-3 py-3 text-slate-600 transition hover:bg-slate-50"><RotateCcw size={17} /></button>
          </div>
        </form>

        <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="min-w-0">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Agencies</h2>
                <p className="mt-1 text-sm text-slate-500">Browse approved profiles and contact an agency with an enquiry.</p>
              </div>
              {!loading && !error && <span className="rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-600 shadow-sm">{filteredAgencies.length} {filteredAgencies.length === 1 ? 'agency' : 'agencies'} found</span>}
            </div>

            {loading ? (
              <div className="space-y-5" role="status" aria-label="Loading approved agencies"><AgencySkeleton /><AgencySkeleton /></div>
            ) : error ? (
              <div className="rounded-3xl border border-red-200 bg-white p-8 text-center" role="alert">
                <h3 className="text-lg font-bold">Agencies could not be loaded</h3>
                <p className="mt-2 text-sm text-slate-600">{error}</p>
                <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900"><RotateCcw size={16} />Retry</button>
              </div>
            ) : filteredAgencies.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
                <Search size={38} className="mx-auto text-slate-300" />
                <h3 className="mt-4 text-xl font-bold">{agencies.length ? 'No agencies match these filters' : 'No approved agencies are listed yet'}</h3>
                <p className="mt-2 text-sm text-slate-500">{agencies.length ? 'Try different search terms or clear the filters.' : 'Please check again later.'}</p>
                {hasFilters && <button type="button" onClick={clearFilters} className="mt-5 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900">Clear filters</button>}
              </div>
            ) : (
              <div className="space-y-5">
                {filteredAgencies.map((agency) => {
                  const address = [agency.address, agency.country].filter(Boolean).filter((value, index, array) => array.indexOf(value) === index).join(', ')
                  const safeWebsite = websiteUrl(agency.website)
                  return (
                    <article key={agency.id} className="group overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-lg">
                      <div className="p-5 sm:p-7">
                        <div className="flex items-start gap-4">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50 text-emerald-800 sm:h-16 sm:w-16"><Building2 size={28} /></div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <h3 className="break-words text-xl font-bold sm:text-2xl">{agency.name}</h3>
                              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-800"><ShieldCheck size={14} />Admin approved</span>
                            </div>
                            {address && <p className="mt-2 flex items-start gap-2 text-sm text-slate-500"><MapPin size={17} className="mt-0.5 shrink-0" />{address}</p>}

                            {agency.services.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{agency.services.map((item) => <span key={item} className="rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">{item}</span>)}</div>}
                            {agency.description && <p className="mt-4 whitespace-pre-line break-words text-sm leading-7 text-slate-600">{agency.description}</p>}

                            {agency.operatingCountries.length > 0 && <div className="mt-5"><p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500"><Globe size={15} />Operating countries</p><div className="flex flex-wrap gap-2">{agency.operatingCountries.map((item) => <span key={item} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">{item}</span>)}</div></div>}

                            {(agency.phone || safeWebsite) && <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
                              {agency.phone && <a href={`tel:${agency.phone}`} className="inline-flex items-center gap-2 hover:text-emerald-800"><Phone size={15} />{agency.phone}</a>}
                              {safeWebsite && <a href={safeWebsite} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 break-all text-emerald-800 hover:underline"><Globe size={15} />Website</a>}
                            </div>}

                            <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-100 pt-5">
                              <Link to={`/agencies/${encodeURIComponent(String(agency.id))}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3 font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50">View profile <ArrowRight size={16} /></Link>
                              <Link to={`/agencies/${encodeURIComponent(String(agency.id))}/contact`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white transition hover:bg-emerald-900">Contact agency <ArrowRight size={16} /></Link>
                            </div>
                          </div>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <aside className="space-y-5 lg:sticky lg:top-24">
            <section className="rounded-3xl bg-gradient-to-br from-emerald-950 to-emerald-800 p-6 text-white shadow-lg">
              <ShieldCheck size={27} />
              <h2 className="mt-4 text-xl font-bold">Approval status</h2>
              <p className="mt-3 text-sm leading-6 text-emerald-100">This directory displays agencies returned by the public API with approved status. Review each profile’s available services and contact information.</p>
            </section>
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-800"><BriefcaseBusiness size={22} /></div><h3 className="font-bold">Find a service</h3></div>
              <p className="mt-3 text-sm leading-6 text-slate-500">Filter by country or service using the information listed by each approved agency.</p>
              <button type="button" onClick={clearFilters} className="mt-4 inline-flex items-center gap-2 font-semibold text-emerald-800 hover:text-emerald-950">Clear all filters <ArrowRight size={16} /></button>
            </section>
          </aside>
        </div>
      </div>
    </main>
  )
}
