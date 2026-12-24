import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, FileText, FileUp, CircleCheck, AlertTriangle, ArrowRight, Eye, EyeOff } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const API = `${API_BASE_URL}/api`
const services = ['Student Visa', 'Work Visa', 'Visitor Visa']
const documents = [
  { id: 'businessRegistration', title: 'Business Registration Certificate', required: true, description: 'PDF or image, maximum 10MB' },
  { id: 'migrationLicense', title: 'Migration License', required: true, description: 'Government-issued immigration authority license' },
  { id: 'governmentCertificate', title: 'Government Registration Certificate', required: true, description: 'National or state authority certificate' },
  { id: 'officePhoto', title: 'Office Photo', required: false, description: 'Shows your physical office' },
]
const inputClass = 'mt-1.5 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 outline-none focus:border-[#0B603A] focus-visible:ring-2 focus-visible:ring-[#0B603A]/20'
const labelClass = 'block text-xs font-bold uppercase tracking-wide text-gray-500'
const AUTOCOMPLETE_BY_FIELD = {
  companyName: 'organization',
  ownerName: 'name',
  email: 'email',
  phone: 'tel',
  address: 'street-address',
  city: 'address-level2',
  website: 'url',
}

async function fetchActiveCountries(signal) {
  const response = await fetch(`${API}/countries`, {
    headers: { Accept: 'application/json' },
    signal,
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || result.success !== true || !Array.isArray(result.countries)) {
    throw new Error('Could not load active countries. Please retry.')
  }
  return result.countries
    .filter((country) => country?.status === 'ACTIVE' && typeof country.name === 'string' && country.name.trim())
    .map((country) => country.name.trim())
}

function isValidPhone(value) {
  const phone = value.trim()
  const digitCount = (phone.match(/\d/g) || []).length
  return phone.length <= 40 && /^\+?[\d\s().-]+$/.test(phone) && digitCount >= 7 && digitCount <= 20
}

export default function AgencyRegister() {
  const navigate = useNavigate()
  const { setAuthenticatedUser } = useAuth()
  const [step, setStep] = useState(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [uploadedFiles, setUploadedFiles] = useState({})
  const [countries, setCountries] = useState([])
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [countriesError, setCountriesError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [form, setForm] = useState({ companyName: '', ownerName: '', email: '', password: '', phone: '', address: '', city: '', website: '', country: '', services: [], countries: [] })

  const loadCountries = useCallback(async () => {
    setCountriesLoading(true)
    setCountriesError('')
    try {
      const activeCountries = await fetchActiveCountries()
      setCountries(activeCountries)
      if (!activeCountries.length) setCountriesError('No active countries are available for selection yet.')
    } catch (requestError) {
      setCountriesError(requestError.message || 'Could not load active countries. Please retry.')
    } finally {
      setCountriesLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchActiveCountries(controller.signal)
      .then((activeCountries) => {
        setCountries(activeCountries)
        if (!activeCountries.length) setCountriesError('No active countries are available for selection yet.')
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setCountriesError(requestError.message || 'Could not load active countries. Please retry.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCountriesLoading(false)
      })
    return () => controller.abort()
  }, [])

  const updateField = (event) => setForm((old) => ({ ...old, [event.target.name]: event.target.value }))
  const toggle = (field, value) => setForm((old) => ({ ...old, [field]: old[field].includes(value) ? old[field].filter((x) => x !== value) : [...old[field], value] }))

  function nextStep(event) {
    event.preventDefault()
    if (countriesLoading || countriesError || !countries.length) return setError('Active countries are not available. Retry loading the country list before continuing.')
    if (!form.companyName.trim() || !form.ownerName.trim() || !form.email.trim() || !form.password || !form.phone.trim() || !form.address.trim() || !form.city.trim()) return setError('Complete all required fields, including your account password.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return setError('Enter a valid business email.')
    if (!isValidPhone(form.phone)) return setError('Enter a valid phone number with 7 to 20 digits.')
    if (form.password.length < 8) return setError('Password must contain at least 8 characters.')
    if (!form.country || !countries.includes(form.country)) return setError('Select an active headquarters country.')
    if (!form.services.length || !form.countries.length || form.countries.some((country) => !countries.includes(country))) return setError('Select at least one service and one active operating country.')
    if (form.website) {
      try {
        const website = new URL(form.website)
        if (!['http:', 'https:'].includes(website.protocol)) throw new Error()
      } catch {
        return setError('Enter a valid website URL beginning with http:// or https://.')
      }
    }
    setError(''); setStep(2); window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function uploadDocument(event, id) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Upload a PDF, JPG, PNG, or WebP file.'); event.target.value = ''; return }
    if (file.size > 10 * 1024 * 1024) { setError('Each file must be 10MB or smaller.'); event.target.value = ''; return }
    setUploadedFiles((old) => ({ ...old, [id]: file })); setError('')
  }

  async function submitDocuments(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    const missing = documents.find((doc) => doc.required && !uploadedFiles[doc.id])
    if (missing) return setError(`Please upload ${missing.title}.`)
    const body = new FormData()
    body.append('companyName', form.companyName.trim())
    body.append('ownerName', form.ownerName.trim())
    body.append('email', form.email.trim().toLowerCase())
    body.append('password', form.password)
    body.append('phone', form.phone.trim())
    body.append('address', form.address.trim())
    body.append('city', form.city.trim())
    body.append('website', form.website.trim())
    body.append('country', form.country)
    body.append('services', JSON.stringify(form.services))
    body.append('operatingCountries', JSON.stringify(form.countries))
    documents.forEach((doc) => { if (uploadedFiles[doc.id]) body.append(doc.id, uploadedFiles[doc.id]) })
    setBusy(true)
    try {
      const response = await fetch(`${API}/agency/register`, { method: 'POST', body, credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || data.success !== true) throw new Error(data.message || 'Application submission failed. Please check the details and try again.')
      if (data.user?.role !== 'AGENCY' || data.agency?.verificationStatus !== 'PENDING') {
        throw new Error('The server returned an unexpected registration response. Contact support before trying again.')
      }
      setAuthenticatedUser(data.user)
      navigate('/agency/application-status', { replace: true, state: { registrationSubmitted: true } })
    } catch (err) { setError(err.message === 'Failed to fetch' ? 'Could not connect to FuturePath. Please try again when the service is available.' : err.message || 'Application submission failed. Please try again.') }
    finally { setBusy(false) }
  }

  return <div className="min-h-screen bg-[#F0F8F5] px-4 py-10"><div className="mx-auto max-w-[620px] rounded-2xl border border-gray-200 bg-white px-5 py-8 shadow-sm sm:px-11">
    {step === 1 ? <>
      <div className="text-center"><Building2 className="mx-auto mb-2 h-10 w-10 text-[#648A91]"/><h1 className="text-2xl font-extrabold text-gray-900">Register your agency</h1><p className="mt-2 text-sm text-gray-500">Create your agency account and submit it for verification.</p></div>
      <Progress step={step}/>
      <form onSubmit={nextStep} className="space-y-4">
        <Field label="Agency / Company Name *" name="companyName" value={form.companyName} onChange={updateField} placeholder="Your agency name"/>
        <Field label="Owner / Director Name *" name="ownerName" value={form.ownerName} onChange={updateField} placeholder="Full name"/>
        <Field label="Business Email *" name="email" type="email" value={form.email} onChange={updateField} placeholder="contact@agency.com"/>
        <div>
          <label className={labelClass} htmlFor="agency-account-password">Account Password * (minimum 8 characters)</label>
          <div className="relative">
            <input
              id="agency-account-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={8}
              required
              value={form.password}
              onChange={updateField}
              placeholder="Create a secure password"
              className={`${inputClass} pr-12`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide account password' : 'Show account password'}
              aria-pressed={showPassword}
              aria-controls="agency-account-password"
              className="absolute right-0.5 top-0.5 flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
            >
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <Field label="Phone Number *" name="phone" type="tel" value={form.phone} onChange={updateField} placeholder="+94..."/>
        <Field label="Office Address *" name="address" value={form.address} onChange={updateField} placeholder="Office address"/>
        <div>
          <label className={labelClass} htmlFor="headquartersCountry">Headquarters country *</label>
          <select id="headquartersCountry" name="country" required value={form.country} onChange={updateField} disabled={countriesLoading || !countries.length} className={inputClass}>
            <option value="">{countriesLoading ? 'Loading active countries…' : 'Select a country'}</option>
            {countries.map((country) => <option key={country} value={country}>{country}</option>)}
          </select>
          {countriesError && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-red-700" role="alert"><span>{countriesError}</span><button type="button" onClick={loadCountries} className="min-h-11 rounded px-1 font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800">Retry</button></div>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="City *" name="city" value={form.city} onChange={updateField} placeholder="Jaffna"/><Field label="Website (optional)" name="website" type="url" value={form.website} onChange={updateField} placeholder="https://..."/></div>
        <fieldset><legend className={labelClass}>Services offered *</legend><div className="mt-3 flex flex-wrap gap-4">{services.map((s) => <label key={s} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={form.services.includes(s)} onChange={() => toggle('services', s)} className="accent-[#0B603A] focus-visible:ring-2 focus-visible:ring-[#0B603A]"/>{s}</label>)}</div></fieldset>
        <fieldset><legend className={labelClass}>Operating countries *</legend><div className="mt-3 flex flex-wrap gap-2">{countries.map((c) => <button type="button" key={c} onClick={() => toggle('countries', c)} aria-pressed={form.countries.includes(c)} className={`min-h-11 max-w-full whitespace-normal break-words rounded-full border px-3 py-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 ${form.countries.includes(c) ? 'border-[#0B603A] bg-emerald-50 text-green-800' : 'border-gray-200 text-gray-600'}`}>{form.countries.includes(c) ? '✓ ' : '+ '}{c}</button>)}</div></fieldset>
        {error && <Error>{error}</Error>}<button type="submit" disabled={countriesLoading || !countries.length} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0B603A] px-4 py-3.5 font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">Continue to Upload Documents <ArrowRight size={18}/></button>
      </form>
    </> : <>
      <div className="text-center"><h1 className="text-2xl font-extrabold">Upload Documents</h1><p className="mt-2 text-sm text-gray-500">Required for agency verification. Each file must be 10MB or smaller.</p></div><Progress step={step}/>
      <form onSubmit={submitDocuments} aria-busy={busy}><div className="space-y-3">{documents.map((doc) => { const file = uploadedFiles[doc.id]; return <div key={doc.id} className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 sm:p-4 ${file ? 'border-green-700 bg-emerald-50' : 'border-gray-200'}`}><div className="shrink-0 rounded-lg bg-white p-3 text-green-800">{file ? <FileText aria-hidden="true"/> : <FileUp aria-hidden="true"/>}</div><div className="min-w-0 flex-1"><p className="break-words text-sm font-bold">{doc.title} {doc.required ? <span className="text-red-500">*</span> : <span className="font-normal text-gray-500">(optional)</span>}</p><p className="mt-1 break-all text-xs text-gray-500">{file ? file.name : doc.description}</p></div><label aria-disabled={busy} className={`inline-flex min-h-11 shrink-0 items-center rounded-lg border border-green-800 px-3 py-2 text-sm font-bold text-green-800 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-emerald-800 ${busy ? 'cursor-wait opacity-60' : 'cursor-pointer'}`}>{file ? 'Change' : 'Upload'}<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" aria-label={`${file ? 'Change' : 'Upload'} ${doc.title}`} disabled={busy} className="sr-only" onChange={(e) => uploadDocument(e, doc.id)}/></label>{file && <CircleCheck className="shrink-0 text-green-700" size={18} aria-hidden="true"/>}</div>})}</div>
        <div className="mt-6 flex gap-3 rounded-xl border border-orange-200 bg-orange-50 p-4"><AlertTriangle className="shrink-0 text-orange-600"/><p className="text-sm text-orange-800">Your application will remain pending until an administrator checks your details and documents.</p></div>
        {error && <Error>{error}</Error>}<button type="submit" disabled={busy} className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3.5 font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800 disabled:cursor-wait disabled:opacity-60">{busy ? 'Submitting...' : 'Submit for Verification'} <ArrowRight size={18}/></button><button type="button" onClick={() => {setStep(1);setError('')}} disabled={busy} className="mt-3 min-h-11 w-full py-2 text-sm text-gray-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60">← Back to Agency Info</button>
      </form>
    </>}
    <p className="mt-6 text-center text-sm text-gray-500">Already have an account? <Link to="/login" state={{ role: 'agency' }} className="rounded font-semibold text-green-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">Log in</Link></p>
  </div></div>
}
function Field({label, ...props}) { return <div><label className={labelClass} htmlFor={props.name}>{label}</label><input id={props.name} autoComplete={props.autoComplete || AUTOCOMPLETE_BY_FIELD[props.name]} required={label.includes('*')} className={inputClass} {...props}/></div> }
function Error({children}) { return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{children}</p> }
function Progress({step}) { return <ol aria-label="Agency registration steps" className="my-8 flex justify-center gap-6 text-sm sm:gap-12">{['Agency Info','Documents'].map((label,i)=><li key={label} aria-current={step===i+1?'step':undefined} className={step===i+1?'font-bold text-green-800':'text-gray-500'}>{i+1}. {label}</li>)}</ol> }
