import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Save, X } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const PROFILE_API = `${API_BASE_URL}/api/agency/profile`
const COUNTRIES_API = `${API_BASE_URL}/api/countries`
const SERVICES = ['Student Visa', 'Work Visa', 'Visitor Visa']

const fieldClass = 'mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500'
const labelClass = 'block text-sm font-semibold text-slate-700'

function formFromProfile(profile) {
  return {
    description: profile.description || '',
    website: profile.website || '',
    phone: profile.phone || '',
    services: Array.isArray(profile.services) ? [...profile.services] : [],
    operatingCountries: Array.isArray(profile.operatingCountries) ? [...profile.operatingCountries] : [],
  }
}

function sameValues(left, right) {
  if (left.length !== right.length) return false
  const normalizedLeft = left.map((value) => String(value).trim().toLowerCase()).sort()
  const normalizedRight = right.map((value) => String(value).trim().toLowerCase()).sort()
  return normalizedLeft.every((value, index) => value === normalizedRight[index])
}

function normalizeProfileText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function isValidAgencyPhone(value) {
  const phone = value.trim()
  const digitCount = (phone.match(/\d/g) || []).length
  return phone.length <= 40 && /^\+?[\d\s().-]+$/.test(phone) && digitCount >= 7 && digitCount <= 20
}

async function getProfile(signal) {
  const response = await fetch(PROFILE_API, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal,
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || result.success !== true || !result.profile) {
    const error = new Error(response.status >= 500
      ? 'Could not load your agency profile. Please retry.'
      : result.message || 'Could not load your agency profile.')
    error.status = response.status
    throw error
  }
  return result.profile
}

async function getActiveCountries(signal) {
  const response = await fetch(COUNTRIES_API, {
    method: 'GET',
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

export default function AgencyProfileSettings() {
  const { refreshSession } = useAuth()
  const [profile, setProfile] = useState(null)
  const [form, setForm] = useState(null)
  const [countries, setCountries] = useState([])
  const [loading, setLoading] = useState(true)
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [error, setError] = useState('')
  const [countriesError, setCountriesError] = useState('')
  const [success, setSuccess] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [profileRetry, setProfileRetry] = useState(0)
  const [countriesRetry, setCountriesRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getProfile(controller.signal)
      .then((result) => {
        setProfile(result)
        setForm(formFromProfile(result))
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          if (requestError.status === 401) void refreshSession()
          setError(requestError.message || 'Could not load your agency profile. Please retry.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [profileRetry, refreshSession])

  useEffect(() => {
    const controller = new AbortController()
    getActiveCountries(controller.signal)
      .then((activeCountries) => {
        setCountries(activeCountries)
        if (!activeCountries.length) setCountriesError('No active countries are available for selection.')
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
  }, [countriesRetry])

  const changes = useMemo(() => {
    if (!profile || !form) return {}
    const payload = {}
    if (normalizeProfileText(form.description) !== normalizeProfileText(profile.description)) payload.description = form.description
    if (normalizeProfileText(form.website) !== normalizeProfileText(profile.website)) payload.website = form.website
    if (normalizeProfileText(form.phone) !== normalizeProfileText(profile.phone)) payload.phone = form.phone
    if (!sameValues(form.services, profile.services || [])) payload.services = form.services
    if (!sameValues(form.operatingCountries, profile.operatingCountries || [])) payload.operatingCountries = form.operatingCountries
    return payload
  }, [form, profile])

  const isApproved = profile?.verificationStatus === 'APPROVED'
  const submittedDate = profile?.submittedAt && !Number.isNaN(new Date(profile.submittedAt).getTime())
    ? new Date(profile.submittedAt).toLocaleDateString()
    : ''
  const activeCountrySet = useMemo(() => new Set(countries.map((country) => country.toLowerCase())), [countries])
  const inactiveSelectedCountries = !countriesLoading && !countriesError
    ? (form?.operatingCountries || []).filter((country) => !activeCountrySet.has(country.toLowerCase()))
    : []

  function retryProfile() {
    setLoading(true)
    setError('')
    setEditing(false)
    setProfileRetry((count) => count + 1)
  }

  function retryCountries() {
    setCountriesLoading(true)
    setCountriesError('')
    setCountriesRetry((count) => count + 1)
  }

  function cancelEditing() {
    setForm(formFromProfile(profile))
    setEditing(false)
    setError('')
    setSuccess('')
  }

  function updateText(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
    setError('')
    setSuccess('')
  }

  function toggleValue(field, value) {
    setForm((current) => ({
      ...current,
      [field]: current[field].includes(value)
        ? current[field].filter((item) => item !== value)
        : [...current[field], value],
    }))
    setError('')
    setSuccess('')
  }

  async function saveProfile(event) {
    event.preventDefault()
    if (saving) return
    setError('')
    setSuccess('')

    if (!isValidAgencyPhone(form.phone)) {
      setError('Enter a valid phone number with 7 to 20 digits.')
      return
    }
    if (form.website.trim()) {
      try {
        const url = new URL(form.website.trim())
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error()
      } catch {
        setError('Enter a website URL beginning with http:// or https://.')
        return
      }
    }
    if (Object.keys(changes).length === 0) {
      setError('There are no profile changes to save.')
      return
    }

    setSaving(true)
    try {
      const response = await fetch(PROFILE_API, {
        method: 'PATCH',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(changes),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.success !== true || !result.profile) {
        if (response.status === 401) void refreshSession()
        if (response.status === 403) retryProfile()
        throw new Error(result.message || 'Could not save your profile. Please retry.')
      }

      setProfile(result.profile)
      setForm(formFromProfile(result.profile))
      setEditing(false)
      setSuccess(result.message || 'Profile updated successfully.')
    } catch (requestError) {
      setError(requestError.message || 'Could not save your profile. Please retry.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl space-y-4" role="status" aria-label="Loading agency profile">
        <div className="h-8 w-56 animate-pulse rounded bg-slate-200" />
        <div className="h-48 animate-pulse rounded-2xl bg-white" />
        <div className="h-64 animate-pulse rounded-2xl bg-white" />
      </main>
    )
  }

  if (error && !profile) {
    return (
      <main className="mx-auto w-full max-w-3xl rounded-2xl border border-red-200 bg-white p-5 shadow-sm sm:p-7" role="alert">
        <h1 className="text-xl font-bold text-red-900">Profile unavailable</h1>
        <p className="mt-2 break-words text-sm leading-6 text-red-800">{error}</p>
        <button type="button" onClick={retryProfile} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
          <RefreshCw size={16} /> Retry
        </button>
      </main>
    )
  }

  if (!profile || !form) return null

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-6" aria-labelledby="agency-profile-title">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-emerald-800">Agency workspace</p>
          <h1 id="agency-profile-title" className="mt-1 break-words text-2xl font-extrabold text-slate-900 sm:text-3xl">Business profile</h1>
          <p className="mt-2 break-words text-sm text-slate-600">Review your agency information and update permitted public profile details.</p>
        </div>
        {!editing && isApproved && (
          <button type="button" onClick={() => { setEditing(true); setError(''); setSuccess('') }} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
            Edit profile
          </button>
        )}
      </div>

      {success && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900" role="status">{success}</p>}
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</p>}

      {!isApproved && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950" role="status">
          {profile.verificationStatus === 'PENDING'
            ? 'Your application is under review. Profile editing is unavailable while verification is pending.'
            : profile.verificationStatus === 'REJECTED'
              ? 'Your application was not approved. Profile editing and document resubmission are unavailable.'
              : 'Profile editing is unavailable for the current verification status.'}
          {' '}You can still review your application <Link to="/agency/application-status" className="font-semibold underline">status</Link>.
        </div>
      )}

      <form onSubmit={saveProfile} className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="agency-identity-heading">
          <h2 id="agency-identity-heading" className="text-lg font-bold text-slate-900">Agency identity and account</h2>
          <p className="mt-1 text-sm text-slate-500">These business identity and account fields are read-only.</p>
          <div className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
            <ReadOnlyField label="Agency name" value={profile.name} />
            <ReadOnlyField label="Account email" value={profile.accountEmail} breakAll />
            <ReadOnlyField label="Business address" value={profile.address} />
            <ReadOnlyField label="Headquarters country" value={profile.country} />
            <ReadOnlyField label="Verification status" value={profile.verificationStatus || 'Unavailable'} />
            {submittedDate && <ReadOnlyField label="Application submitted" value={submittedDate} />}
          </div>
          {profile.verificationStatus === 'REJECTED' && profile.rejectionReason && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <p className="font-semibold">Review reason</p>
              <p className="mt-1 break-words">{profile.rejectionReason}</p>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="editable-profile-heading">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 id="editable-profile-heading" className="text-lg font-bold text-slate-900">Profile details</h2>
              <p className="mt-1 text-sm text-slate-500">Public profile details use the same fields shown in the approved agency directory.</p>
            </div>
            {!isApproved && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Read only</span>}
          </div>

          <div className="mt-5 space-y-5">
            <div>
              <label htmlFor="agency-description" className={labelClass}>Description</label>
              <textarea id="agency-description" name="description" value={form.description} onChange={updateText} maxLength={5000} rows={5} readOnly={!editing || saving} className={`${fieldClass} resize-y`} aria-describedby="agency-description-count" />
              <p id="agency-description-count" className="mt-1 text-right text-xs text-slate-500">{form.description.length}/5000</p>
            </div>

            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="agency-website" className={labelClass}>Website</label>
                <input id="agency-website" name="website" type="url" value={form.website} onChange={updateText} maxLength={2048} readOnly={!editing || saving} placeholder="https://example.test" className={fieldClass} />
              </div>
              <div>
                <label htmlFor="agency-phone" className={labelClass}>Phone number</label>
                <input id="agency-phone" name="phone" type="tel" value={form.phone} onChange={updateText} maxLength={40} required={editing} readOnly={!editing || saving} className={fieldClass} />
                {editing && <p className="mt-1 text-xs text-slate-500">Use 7â€“20 digits. International prefixes and common separators are accepted.</p>}
              </div>
            </div>

            <fieldset>
              <legend className={labelClass}>Services</legend>
              {editing ? (
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-3">
                  {SERVICES.map((service) => (
                    <label key={service} className="inline-flex min-h-10 items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={form.services.includes(service)} onChange={() => toggleValue('services', service)} disabled={saving} className="h-4 w-4 accent-emerald-800 disabled:opacity-60" />
                      {service}
                    </label>
                  ))}
                </div>
              ) : (
                <p className="mt-2 break-words text-sm text-slate-700">{profile.services?.length ? profile.services.join(', ') : 'No services listed.'}</p>
              )}
            </fieldset>

            <fieldset>
              <legend className={labelClass}>Operating countries</legend>
              {editing && countriesLoading && <p className="mt-2 text-xs text-slate-500" role="status">Loading active countriesâ€¦</p>}
              {editing ? (
                <>
                  {countriesError && (
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-red-700" role="alert">
                      <span>{countriesError}</span>
                      <button type="button" onClick={retryCountries} className="font-semibold underline">Retry</button>
                    </p>
                  )}
                  {!countriesLoading && !countriesError && (
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-3">
                      {countries.map((country) => (
                        <label key={country} className="inline-flex min-h-10 max-w-full items-center gap-2 break-words text-sm text-slate-700">
                          <input type="checkbox" checked={form.operatingCountries.includes(country)} onChange={() => toggleValue('operatingCountries', country)} disabled={saving} className="h-4 w-4 shrink-0 accent-emerald-800 disabled:opacity-60" />
                          <span className="break-words">{country}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {inactiveSelectedCountries.length > 0 && (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                      <p>These selected countries are no longer active. Remove or replace them before updating operating countries.</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {inactiveSelectedCountries.map((country) => (
                          <button key={country} type="button" onClick={() => toggleValue('operatingCountries', country)} disabled={saving} className="max-w-full break-words rounded-full border border-amber-300 bg-white px-3 py-1.5 text-left text-xs font-semibold disabled:opacity-60">
                            Remove {country}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-2 break-words text-sm text-slate-700">{profile.operatingCountries?.length ? profile.operatingCountries.join(', ') : 'No operating countries listed.'}</p>
              )}
            </fieldset>
          </div>
        </section>

        {editing && (
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={cancelEditing} disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60">
              <X size={16} /> Cancel
            </button>
            <button type="submit" disabled={saving || !Object.keys(changes).length || countriesLoading} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">
              <Save size={16} /> {saving ? 'Savingâ€¦' : 'Save changes'}
            </button>
          </div>
        )}
      </form>
    </main>
  )
}

function ReadOnlyField({ label, value, breakAll = false }) {
  return (
    <div className="min-w-0">
      <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">{label}</span>
      <p className={`mt-1 min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 ${breakAll ? 'break-all' : 'break-words'}`} aria-readonly="true">
        {value || 'Not provided'}
      </p>
    </div>
  )
}
