import API_URL from '../../config/api'

const GENERIC_ERROR = 'Scholarship information could not be loaded. Please try again.'

export async function requestScholarshipData(path, options = {}) {
  let response

  try {
    response = await fetch(API_URL + path, {
      ...options,
      credentials: 'omit',
      headers: {
        Accept: 'application/json',
        ...options.headers,
      },
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error(GENERIC_ERROR, { cause: error })
  }

  const body = await response.json().catch(() => null)
  if (!response.ok || body?.success === false) {
    const error = new Error(
      response.status === 404
        ? 'This scholarship is not available or is no longer publicly listed.'
        : GENERIC_ERROR,
    )
    error.status = response.status
    throw error
  }

  return body
}

export function buildScholarshipQuery(filters = {}) {
  const params = new URLSearchParams()
  for (const key of ['q', 'countryId', 'universityId', 'fundingType', 'page', 'pageSize']) {
    const value = filters[key]
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params.set(key, String(value).trim())
    }
  }
  return params.toString()
}

export function getScholarships(filters = {}, options = {}) {
  const query = buildScholarshipQuery(filters)
  return requestScholarshipData(`/api/scholarships${query ? `?${query}` : ''}`, options)
}

export function getScholarship(id, options = {}) {
  return requestScholarshipData(`/api/scholarships/${encodeURIComponent(id)}`, options)
}

export function getActiveCountries(options = {}) {
  return requestScholarshipData('/api/countries', options)
}

export function formatFundingAmount(scholarship) {
  if (scholarship?.fundingAmount === null || scholarship?.fundingAmount === undefined || !scholarship?.fundingCurrency) {
    return ''
  }

  const amount = Number(scholarship.fundingAmount)
  if (!Number.isFinite(amount)) return ''
  return `${scholarship.fundingCurrency} ${amount.toLocaleString('en', { maximumFractionDigits: 2 })}`
}

export function formatScholarshipDeadline(value) {
  if (!value) return ''
  const datePart = String(value).slice(0, 10)
  const date = new Date(`${datePart}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== datePart) return ''
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function safeApplicationUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : ''
  } catch {
    return ''
  }
}
