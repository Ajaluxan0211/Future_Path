import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Globe,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Send,
} from 'lucide-react'
import { getPublicAgency, submitAgencyEnquiry } from '../Agencies/agencyApi'
import useAuth from '../../auth/useAuth'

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
    <main className="flex min-h-[60vh] items-center justify-center bg-[#f3f8f5] px-5 py-10">
      <div className="flex items-center gap-3 text-gray-600" role="status"><LoaderCircle size={28} className="animate-spin text-emerald-800" /><span>Loading approved agency...</span></div>
    </main>
  )
}

function AgencyUnavailable({ notFound, message, onRetry }) {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center bg-[#f3f8f5] px-5 text-center">
      <Building2 size={42} className="text-gray-400" />
      <h1 className="mt-4 text-2xl font-bold">{notFound ? 'Agency unavailable' : 'Agency information could not be loaded'}</h1>
      <p className="mt-2 max-w-lg text-sm leading-6 text-gray-500">{message}</p>
      {!notFound && <button type="button" onClick={onRetry} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900"><RotateCcw size={16} />Retry</button>}
      <Link to="/agencies" className="mt-4 rounded-xl border border-gray-200 bg-white px-5 py-3 font-semibold text-emerald-800">Back to agencies</Link>
    </main>
  )
}

export default function AgencyContact() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const { status: authStatus, user } = useAuth()
  const initialService = (searchParams.get('service') || '').slice(0, 180)
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ id: '', attempt: -1, loading: true, agency: null, error: null })
  const [form, setForm] = useState({
    contactName: '',
    email: '',
    phone: '',
    subject: initialService ? `Enquiry about ${initialService}` : '',
    message: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [success, setSuccess] = useState('')
  const submitLock = useRef(false)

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
    return <AgencyUnavailable notFound={notFound} message={notFound ? 'This agency is not currently approved or publicly listed.' : request.error?.message} onRetry={() => setAttempt((value) => value + 1)} />
  }

  const agency = request.agency
  const address = [agency.address, agency.country].filter(Boolean).filter((value, index, array) => array.indexOf(value) === index).join(', ')
  const website = websiteUrl(agency.website)

  function handleChange(event) {
    setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }))
    setSubmitError('')
    setSuccess('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitLock.current) return

    const payload = {
      contactName: form.contactName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      subject: form.subject.trim(),
      message: form.message.trim(),
    }

    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)
    if (
      !payload.contactName
      || payload.contactName.length > 160
      || !validEmail
      || payload.email.length > 254
      || payload.phone.length > 40
      || payload.subject.length > 200
      || payload.message.length < 10
      || payload.message.length > 4000
    ) {
      setSubmitError('Check that your name and email are valid and that the message contains 10 to 4000 characters.')
      return
    }

    submitLock.current = true
    setSubmitting(true)
    setSubmitError('')
    setSuccess('')
    try {
      const result = await submitAgencyEnquiry(agency.id, payload)
      if (result?.success !== true || !result?.enquiry?.id) {
        throw new Error('Your enquiry could not be confirmed. Please try again.')
      }
      setSuccess('Your enquiry has been submitted successfully. It was saved for this approved agency; no response email is sent automatically.')
    } catch (error) {
      setSubmitError(error?.message || 'Your enquiry could not be submitted. Please try again.')
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f3f8f5] text-gray-900">
      <div className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-4">
          <Link to={`/agencies/${encodeURIComponent(agency.id)}`} className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-emerald-800"><ArrowLeft size={16} />Back to {agency.name}</Link>
        </div>
      </div>

      <section className="relative overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-800 to-emerald-600 px-5 py-12 text-white sm:py-16">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-white/15" />
        <div className="relative mx-auto max-w-6xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200"><CheckCircle2 size={16} />Approved agency contact</div>
          <h1 className="mt-4 break-words text-3xl font-bold sm:text-4xl">Send an enquiry to {agency.name}</h1>
          {address && <p className="mt-3 flex items-start gap-2 text-sm text-emerald-50 sm:text-base"><MapPin size={18} className="mt-0.5 shrink-0" />{address}</p>}
          <p className="mt-4 max-w-2xl text-sm leading-7 text-emerald-50/90">Your message will be saved for this agency. FuturePath does not send a response email automatically.</p>
        </div>
      </section>

      <main className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-6 px-5 py-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
          <h2 className="text-xl font-bold">Enquiry details</h2>
          <p className="mt-2 text-sm text-gray-500">Fields marked with * are required.</p>

          {submitError && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">{submitError}</p>}
          {success && (
            <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
              <p>{success}</p>
              {authStatus === 'authenticated' && user?.role === 'USER' && (
                <Link to="/student/enquiries" className="mt-3 inline-flex items-center font-semibold text-[#075C36] underline underline-offset-2">
                  View my enquiry history
                </Link>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="agency-enquiry-name" className="mb-2 block text-sm font-semibold">Your name *</label>
                <input id="agency-enquiry-name" name="contactName" value={form.contactName} onChange={handleChange} required maxLength={160} autoComplete="name" placeholder="Enter your name" className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50" />
              </div>
              <div>
                <label htmlFor="agency-enquiry-email" className="mb-2 block text-sm font-semibold">Email address *</label>
                <input id="agency-enquiry-email" name="email" type="email" value={form.email} onChange={handleChange} required maxLength={254} autoComplete="email" placeholder="you@example.com" className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50" />
              </div>
            </div>

            <div>
              <label htmlFor="agency-enquiry-phone" className="mb-2 block text-sm font-semibold">Phone number</label>
              <input id="agency-enquiry-phone" name="phone" value={form.phone} onChange={handleChange} maxLength={40} autoComplete="tel" placeholder="Optional" className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50" />
            </div>

            <div>
              <label htmlFor="agency-enquiry-subject" className="mb-2 block text-sm font-semibold">Subject</label>
              <input id="agency-enquiry-subject" name="subject" value={form.subject} onChange={handleChange} maxLength={200} placeholder="Optional" className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50" />
            </div>

            <div>
              <label htmlFor="agency-enquiry-message" className="mb-2 block text-sm font-semibold">Your message *</label>
              <textarea id="agency-enquiry-message" name="message" value={form.message} onChange={handleChange} required minLength={10} maxLength={4000} rows={6} placeholder={`Hello ${agency.name}, I would like to ask about...`} className="w-full resize-y rounded-xl border border-gray-200 px-4 py-3 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50" />
              <p className="mt-1 text-right text-xs text-gray-400">{form.message.length}/4000</p>
            </div>

            <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3.5 font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
              {submitting ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}
              {submitting ? 'Submitting…' : 'Submit enquiry'}
            </button>
            <p className="text-xs leading-5 text-gray-500">If you are signed in as a student, the backend associates the enquiry with your verified session. Your account ID is not submitted in this form.</p>
          </form>
        </section>

        <aside className="space-y-5">
          <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3"><div className="rounded-2xl bg-emerald-50 p-3 text-emerald-800"><Building2 size={26} /></div><div className="min-w-0"><h2 className="break-words font-bold">{agency.name}</h2><p className="mt-1 text-xs text-gray-500">Approved agency</p></div></div>
            <div className="mt-6 space-y-5 border-t border-gray-100 pt-5">
              {address && <div className="flex gap-3"><MapPin size={18} className="mt-1 shrink-0 text-emerald-800" /><div><p className="text-xs text-gray-500">Location</p><p className="mt-1 text-sm leading-6">{address}</p></div></div>}
              {agency.phone && <div className="flex gap-3"><Phone size={18} className="mt-1 shrink-0 text-emerald-800" /><div><p className="text-xs text-gray-500">Phone</p><a href={`tel:${agency.phone}`} className="mt-1 block text-sm hover:text-emerald-800">{agency.phone}</a></div></div>}
              {website && <div className="flex gap-3"><Globe size={18} className="mt-1 shrink-0 text-emerald-800" /><div className="min-w-0"><p className="text-xs text-gray-500">Website</p><a href={website} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-sm text-emerald-800 underline">{agency.website}</a></div></div>}
            </div>
            <Link to={`/agencies/${encodeURIComponent(agency.id)}`} className="mt-6 flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold hover:border-emerald-300 hover:bg-emerald-50"><ArrowLeft size={16} />View agency profile</Link>
          </section>

          <section className="rounded-3xl bg-emerald-950 p-6 text-white"><Mail size={23} className="text-emerald-300" /><h3 className="mt-4 font-bold">What happens next?</h3><p className="mt-2 text-sm leading-6 text-emerald-100">Your enquiry is recorded for the agency. This form does not send an email or promise a response time.</p><Link to="/agencies" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-white hover:underline">Browse agencies <ArrowRight size={15} /></Link></section>
        </aside>
      </main>
    </div>
  )
}
