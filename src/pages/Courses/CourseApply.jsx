import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Building2, ExternalLink, MapPin, RotateCcw } from 'lucide-react'
import Footer from '../../components/Footer'
import { getPublicAgencies } from '../Agencies/agencyApi'
import { requestCourseData, toCourseApplicationView } from './courseApi'

function safeWebsite(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : ''
  } catch {
    return ''
  }
}

function asList(value) {
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' && item.trim())
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.filter((item) => typeof item === 'string' && item.trim())
  } catch {
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }
  return []
}

function AgencyCard({ agency }) {
  const name = agency.name || 'Approved agency'
  const location = [agency.address, agency.country]
    .filter(Boolean)
    .filter((value, index, values) => values.indexOf(value) === index)
    .join(', ')
  const services = asList(agency.services)
  const website = safeWebsite(agency.website)

  return (
    <article className="min-w-0 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex min-w-0 items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800"><Building2 size={21} /></div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">Approved listing</div>
          <h3 className="break-words text-base font-bold text-gray-900 [overflow-wrap:anywhere]">{name}</h3>
          {location && <p className="mt-1 flex min-w-0 items-start gap-1.5 break-words text-xs text-gray-500 [overflow-wrap:anywhere]"><MapPin size={13} className="mt-0.5 shrink-0" /><span>{location}</span></p>}
        </div>
      </div>

      {agency.description && <p className="mt-4 whitespace-pre-line break-words text-sm leading-6 text-gray-600 [overflow-wrap:anywhere]">{agency.description}</p>}

      {services.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Listed services</p>
          <div className="flex flex-wrap gap-2">
            {services.map((service) => <span key={service} className="max-w-full break-words rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-700 [overflow-wrap:anywhere]">{service}</span>)}
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row">
        <Link to={`/agencies/${encodeURIComponent(agency.id)}`} className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-center text-sm font-semibold text-gray-700 hover:bg-gray-50">
          View profile <ArrowRight size={15} />
        </Link>
        <Link to={`/agencies/${encodeURIComponent(agency.id)}/contact`} className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#094a2e]">
          Contact agency <ArrowRight size={15} />
        </Link>
      </div>
      {website && <a href={website} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex max-w-full items-center gap-1.5 break-all text-xs font-medium text-emerald-800 hover:underline [overflow-wrap:anywhere]">Visit agency website <ExternalLink size={12} className="shrink-0" /></a>}
    </article>
  )
}

function ErrorState({ title, message, onRetry, backTo }) {
  return (
    <main className="min-h-[60vh] bg-[#F0F7F4] px-4 py-12 sm:px-8">
      <section className="mx-auto max-w-3xl rounded-2xl border border-red-200 bg-white p-6 text-center sm:p-8" role="alert">
        <h1 className="text-xl font-bold text-gray-900">{title}</h1>
        <p className="mt-2 text-sm text-gray-600">{message}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {onRetry && <button type="button" onClick={onRetry} className="inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-5 py-2.5 text-sm font-semibold text-white"><RotateCcw size={14} />Retry</button>}
          <Link to={backTo} className="rounded-lg border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700">Back to courses</Link>
        </div>
      </section>
    </main>
  )
}

export default function CourseApply() {
  const { id } = useParams()
  const [courseRecord, setCourseRecord] = useState(null)
  const [courseLoading, setCourseLoading] = useState(true)
  const [courseError, setCourseError] = useState(null)
  const [courseRetry, setCourseRetry] = useState(0)
  const [agencyState, setAgencyState] = useState({ loading: true, agencies: [], error: '' })
  const [agencyRetry, setAgencyRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadCourse() {
      setCourseLoading(true)
      setCourseError(null)
      try {
        const body = await requestCourseData(`/api/courses/${encodeURIComponent(id)}`, { signal: controller.signal })
        if (!controller.signal.aborted) setCourseRecord(body?.course || null)
      } catch (error) {
        if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setCourseRecord(null)
          setCourseError(error)
        }
      } finally {
        if (!controller.signal.aborted) setCourseLoading(false)
      }
    }

    void loadCourse()
    return () => controller.abort()
  }, [id, courseRetry])

  useEffect(() => {
    const controller = new AbortController()

    async function loadAgencies() {
      setAgencyState({ loading: true, agencies: [], error: '' })
      try {
        const agencies = await getPublicAgencies({ signal: controller.signal })
        if (!controller.signal.aborted) {
          setAgencyState({
            loading: false,
            agencies: agencies.filter((agency) => String(agency.verificationStatus).toUpperCase() === 'APPROVED'),
            error: '',
          })
        }
      } catch (error) {
        if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setAgencyState({ loading: false, agencies: [], error: 'Approved agency listings could not be loaded.' })
        }
      }
    }

    void loadAgencies()
    return () => controller.abort()
  }, [agencyRetry])

  if (courseLoading) {
    return <div className="min-h-screen bg-[#F0F7F4]"><main className="mx-auto max-w-5xl animate-pulse px-5 py-10 sm:px-8" role="status">Loading course information…</main><Footer /></div>
  }

  if (courseError || !courseRecord) {
    const notFound = courseError?.status === 404 || (!courseError && !courseRecord)
    return <div className="min-h-screen bg-[#F0F7F4]"><ErrorState title={notFound ? 'Course not found' : 'Course information could not be loaded'} message={notFound ? 'This course is not publicly available.' : courseError?.message || 'Please try again.'} onRetry={!notFound ? () => setCourseRetry((count) => count + 1) : null} backTo="/courses" /><Footer /></div>
  }

  const course = toCourseApplicationView(courseRecord)
  const summary = [
    ['University', course.university],
    ['Country', course.country],
    ['Subject', course.subject],
    ['Category', course.category],
    ['Duration', course.duration],
    ['Tuition', `${course.tuition}${course.tuitionPeriod ? ` · ${course.tuitionPeriod}` : ''}`],
    ['English requirement', course.englishRequirement],
    ...(course.intake ? [['Available intake', course.intake]] : []),
  ]

  return (
    <div className="min-h-screen bg-[#F0F7F4] pb-10">
      <div className="border-b border-gray-100 bg-white">
        <div className="mx-auto flex min-w-0 max-w-6xl flex-wrap items-center gap-2 px-4 py-3 text-sm text-gray-500 sm:px-8">
          <Link to="/courses" className="shrink-0 hover:text-gray-800">Courses</Link>
          <span aria-hidden="true">›</span>
          <Link to={`/courses/${encodeURIComponent(courseRecord.id)}`} className="min-w-0 break-words hover:text-gray-800 [overflow-wrap:anywhere]">{course.title}</Link>
          <span aria-hidden="true">›</span>
          <span className="font-semibold text-gray-900">Application guidance</span>
        </div>
      </div>

      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-8">
          <p className="mb-2 text-xs font-bold uppercase tracking-widest text-emerald-800">Course information</p>
          <h1 className="break-words text-2xl font-bold text-gray-900 [overflow-wrap:anywhere]">How to proceed with {course.title}</h1>
          <p className="mt-2 break-words text-sm text-gray-600 [overflow-wrap:anywhere]">{course.university} · {course.country}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-gray-700">
            <span className="max-w-full break-words rounded-full bg-gray-100 px-3 py-1.5 [overflow-wrap:anywhere]">{course.duration}</span>
            <span className="max-w-full break-words rounded-full bg-gray-100 px-3 py-1.5 [overflow-wrap:anywhere]">{course.tuition}{course.tuitionPeriod ? ` · ${course.tuitionPeriod}` : ''}</span>
            {course.englishRequirement !== 'English requirement not listed' && <span className="max-w-full break-words rounded-full bg-gray-100 px-3 py-1.5 [overflow-wrap:anywhere]">English: {course.englishRequirement}</span>}
            {course.intake && <span className="max-w-full break-words rounded-full bg-gray-100 px-3 py-1.5 [overflow-wrap:anywhere]">Intake: {course.intake}</span>}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl min-w-0 grid-cols-1 gap-6 px-4 py-7 sm:px-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
        <section className="min-w-0">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6">
            <h2 className="font-bold text-emerald-950">Application guidance</h2>
            <p className="mt-2 break-words text-sm leading-6 text-emerald-950 [overflow-wrap:anywhere]">
              FuturePath does not submit course applications. Contact the university or an agency directly and follow the institution's official application instructions. The agencies below are approved directory listings; they are not matched to this course and are not a guarantee of service or outcome.
            </p>
          </div>

          <div className="mt-8">
            <div className="mb-4 flex min-w-0 flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-gray-900">Approved agency directory</h2>
                <p className="mt-1 text-sm text-gray-600">Review each profile to decide whether you want to contact the agency.</p>
              </div>
              <Link to="/agencies" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-emerald-800">All agencies <ArrowRight size={14} /></Link>
            </div>

            {agencyState.loading ? (
              <div className="space-y-3" role="status" aria-label="Loading approved agencies">
                {[1, 2].map((item) => <div key={item} className="h-44 animate-pulse rounded-2xl border border-gray-200 bg-white" />)}
              </div>
            ) : agencyState.error ? (
              <div className="rounded-2xl border border-red-200 bg-white p-6 text-center" role="alert">
                <p className="text-sm text-gray-700">{agencyState.error}</p>
                <button type="button" onClick={() => setAgencyRetry((count) => count + 1)} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white"><RotateCcw size={14} />Retry</button>
              </div>
            ) : agencyState.agencies.length === 0 ? (
              <p className="rounded-2xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-600">No approved agency listings are currently available.</p>
            ) : (
              <div className="grid min-w-0 grid-cols-1 gap-3">
                {agencyState.agencies.map((agency) => <AgencyCard key={agency.id} agency={agency} />)}
              </div>
            )}
          </div>
        </section>

        <aside className="min-w-0 space-y-5">
          <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
            <h2 className="mb-3 border-b border-gray-100 pb-3 text-base font-bold text-gray-900">Course summary</h2>
            <dl>
              {summary.map(([label, value]) => (
                <div key={label} className="grid min-w-0 grid-cols-[minmax(6rem,0.7fr)_minmax(0,1fr)] gap-3 border-b border-gray-50 py-3 last:border-0">
                  <dt className="text-sm text-gray-500">{label}</dt>
                  <dd className="min-w-0 break-words text-right text-sm font-semibold text-gray-900 [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
            {courseRecord.entryRequirements && <div className="mt-4 border-t border-gray-100 pt-4"><h3 className="text-sm font-semibold text-gray-800">Entry requirements</h3><p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-gray-600 [overflow-wrap:anywhere]">{courseRecord.entryRequirements}</p></div>}
          </section>

          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <h2 className="font-bold text-emerald-950">Next step</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-950">Check the university's official website for its current application process.</p>
            <Link to={`/courses/${encodeURIComponent(courseRecord.id)}`} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900">Back to course details <ArrowRight size={15} /></Link>
          </section>
        </aside>
      </main>
      <Footer />
    </div>
  )
}
