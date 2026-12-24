import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  Clock3,
  Coins,
  FileText,
  ListOrdered,
  MapPin,
  RotateCw,
} from 'lucide-react'
import { formatProcessingTime, formatVisaFee, getVisa } from './visaApi'

function VisaDetailSkeleton() {
  return (
    <main className="mx-auto min-h-screen max-w-6xl animate-pulse px-5 py-8 sm:px-8" role="status" aria-label="Loading visa information">
      <div className="mb-6 h-4 w-32 rounded bg-gray-200" />
      <div className="mb-3 h-8 w-2/3 rounded bg-gray-200" />
      <div className="mb-8 h-4 w-1/2 rounded bg-gray-100" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="h-40 rounded-2xl bg-gray-100 lg:col-span-2" />
        <div className="h-40 rounded-2xl bg-gray-100" />
        <div className="h-56 rounded-2xl bg-gray-100 lg:col-span-2" />
        <div className="h-56 rounded-2xl bg-gray-100" />
      </div>
    </main>
  )
}

function Fact({ icon: Icon, label, value }) {
  if (!value) return null
  return (
    <div className="flex min-w-0 gap-3 rounded-xl bg-[#F7FAF8] p-4">
      <Icon size={18} className="mt-0.5 shrink-0 text-[#0D5C3A]" />
      <div className="min-w-0">
        <dt className="text-xs font-medium text-gray-500">{label}</dt>
        <dd className="mt-1 whitespace-pre-line break-words text-sm font-semibold text-gray-900">{value}</dd>
      </div>
    </div>
  )
}

function DetailSection({ title, children, className = '' }) {
  return (
    <section className={`rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6 ${className}`}>
      <h2 className="mb-4 text-lg font-bold text-gray-900">{title}</h2>
      {children}
    </section>
  )
}

function RequirementItems({ items, emptyMessage }) {
  if (items.length === 0) return <p className="text-sm text-gray-500">{emptyMessage}</p>

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.id} className="rounded-xl border border-gray-100 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900">{item.title}</h3>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${item.isRequired ? 'bg-[#EBF7F1] text-[#0D5C3A]' : 'bg-gray-100 text-gray-600'}`}>
              {item.isRequired ? 'Required' : 'Optional'}
            </span>
          </div>
          {item.details && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-gray-600">{item.details}</p>}
        </li>
      ))}
    </ul>
  )
}

function ErrorPanel({ title, message, onRetry }) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-8 text-center" role="alert">
      <h1 className="text-lg font-bold text-gray-900">{title}</h1>
      <p className="mt-2 text-sm text-gray-600">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#094a2e]"
      ><RotateCw size={14} /> Retry</button>
      <div><Link to="/visas" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#0D5C3A] hover:underline"><ArrowLeft size={15} /> Back to visas</Link></div>
    </div>
  )
}

export default function VisaDetail() {
  const { id } = useParams()
  const [retry, setRetry] = useState(0)
  const requestKey = `${id}:${retry}`
  const [result, setResult] = useState({ key: '', status: 'loading', visa: null, error: null })

  useEffect(() => {
    const controller = new AbortController()

    async function loadVisa() {
      try {
        const body = await getVisa(id, { signal: controller.signal })
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, status: 'success', visa: body?.visa || null, error: null })
        }
      } catch (requestError) {
        if (!controller.signal.aborted && requestError?.name !== 'AbortError') {
          setResult({ key: requestKey, status: 'error', visa: null, error: requestError })
        }
      }
    }

    void loadVisa()
    return () => controller.abort()
  }, [id, retry, requestKey])

  const resultIsCurrent = result.key === requestKey
  if (!resultIsCurrent || result.status === 'loading') return <VisaDetailSkeleton />

  if (result.status === 'error') {
    const notFound = result.error?.status === 404
    if (notFound) {
      return (
        <main className="min-h-screen bg-[#F0F7F4] px-5 py-14 sm:px-8">
          <div className="mx-auto max-w-xl rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-xl font-bold text-gray-900">Visa record not found</h1>
            <p className="mt-2 text-sm text-gray-600">This visa is not publicly available. It may be unpublished or its country may no longer be active.</p>
            <Link to="/visas" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#094a2e]"><ArrowLeft size={15} /> Back to visas</Link>
          </div>
        </main>
      )
    }
    return (
      <main className="min-h-screen bg-[#F0F7F4] px-5 py-14 sm:px-8">
        <ErrorPanel
          title="Visa information could not be loaded"
          message={result.error?.message || 'Please retry the request.'}
          onRetry={() => setRetry((count) => count + 1)}
        />
      </main>
    )
  }

  const visa = result.visa
  if (!visa) {
    return (
      <main className="min-h-screen bg-[#F0F7F4] px-5 py-14 sm:px-8">
        <div className="mx-auto max-w-xl rounded-2xl border border-gray-200 bg-white p-8 text-center">
          <h1 className="text-xl font-bold text-gray-900">Visa record not found</h1>
          <p className="mt-2 text-sm text-gray-600">This visa is not publicly available.</p>
          <Link to="/visas" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#0D5C3A] hover:underline"><ArrowLeft size={15} /> Back to visas</Link>
        </div>
      </main>
    )
  }

  const requirements = (Array.isArray(visa.requirements) ? visa.requirements : [])
    .filter((item) => item.kind === 'REQUIREMENT')
    .slice()
    .sort((first, second) => Number(first.sortOrder) - Number(second.sortOrder))
  const documents = (Array.isArray(visa.requirements) ? visa.requirements : [])
    .filter((item) => item.kind === 'DOCUMENT')
    .slice()
    .sort((first, second) => Number(first.sortOrder) - Number(second.sortOrder))
  const steps = (Array.isArray(visa.steps) ? visa.steps : [])
    .slice()
    .sort((first, second) => Number(first.sortOrder) - Number(second.sortOrder))

  const fee = formatVisaFee(visa)
  const processing = formatProcessingTime(visa)

  return (
    <main className="min-h-screen bg-[#F0F7F4] px-5 py-7 sm:px-8 sm:py-9">
      <div className="mx-auto max-w-6xl">
        <Link to="/visas" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#0D5C3A] hover:underline"><ArrowLeft size={16} /> Back to visas</Link>

        <header className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-gray-500">
            <span className="inline-flex items-center gap-1.5"><MapPin size={14} className="text-[#0D5C3A]" />{visa.country?.name || 'Country not listed'}</span>
            {visa.country?.code && <span className="rounded-full bg-gray-100 px-2 py-1 uppercase tracking-wide">{visa.country.code}</span>}
            {visa.category && <span className="rounded-full bg-[#EBF7F1] px-2.5 py-1 text-[#0D5C3A]">{visa.category}</span>}
          </div>
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{visa.name}</h1>
          {visa.summary && <p className="mt-3 max-w-4xl whitespace-pre-line text-sm leading-6 text-gray-600 sm:text-base">{visa.summary}</p>}
        </header>

        <dl className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {fee && <Fact icon={Coins} label="Visa fee" value={fee} />}
          {processing && <Fact icon={Clock3} label="Processing time" value={processing} />}
          {visa.workRights && <Fact icon={Briefcase} label="Work rights" value={visa.workRights} />}
          {visa.postStudyWork && <Fact icon={BookOpen} label="Post-study work" value={visa.postStudyWork} />}
        </dl>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <DetailSection title="Requirements">
            <RequirementItems items={requirements} emptyMessage="No requirements are listed for this visa." />
          </DetailSection>
          <DetailSection title="Required documents">
            <RequirementItems items={documents} emptyMessage="No documents are listed for this visa." />
          </DetailSection>
          <DetailSection title="Application process" className="lg:col-span-2">
            {steps.length === 0 ? (
              <p className="text-sm text-gray-500">No application steps are listed for this visa.</p>
            ) : (
              <ol className="space-y-3">
                {steps.map((step, index) => (
                  <li key={step.id} className="flex gap-4 rounded-xl border border-gray-100 p-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EBF7F1] text-sm font-bold text-[#0D5C3A]">{index + 1}</span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-gray-900">{step.title}</h3>
                      {step.description && <p className="mt-1 whitespace-pre-line text-sm leading-6 text-gray-600">{step.description}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-4 flex items-start gap-2 border-t border-gray-100 pt-4 text-xs leading-5 text-gray-500">
              <FileText size={14} className="mt-0.5 shrink-0" />
              Follow the information shown in this visa record and verify current instructions with the relevant authority before applying.
            </p>
          </DetailSection>
        </div>

        <div className="mt-6 flex items-center gap-2 text-xs text-gray-500">
          <ListOrdered size={14} /> Requirements, documents and steps are shown in the order provided.
        </div>
      </div>
    </main>
  )
}
