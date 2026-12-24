import API_URL from '../../config/api'

const GENERIC_ERROR = 'University information could not be loaded. Please retry.'

export async function requestUniversityData(path, options = {}) {
  let response

  try {
    response = await fetch(API_URL + path, {
      ...options,
      credentials: 'include',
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
        ? 'This university is not available or is no longer publicly listed.'
        : GENERIC_ERROR,
    )
    error.status = response.status
    throw error
  }

  return body
}

export function formatUniversityAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return ''
  return amount.toLocaleString('en', { maximumFractionDigits: 2 })
}

export function formatUniversityTuition(university) {
  const minimum = university?.tuitionMin == null ? null : formatUniversityAmount(university.tuitionMin)
  const maximum = university?.tuitionMax == null ? null : formatUniversityAmount(university.tuitionMax)
  const currency = university?.tuitionCurrency

  if (minimum && maximum) {
    return `${currency ? `${currency} ` : ''}${minimum} – ${currency ? `${currency} ` : ''}${maximum}`
  }
  if (minimum) return `From ${currency ? `${currency} ` : ''}${minimum}`
  if (maximum) return `Up to ${currency ? `${currency} ` : ''}${maximum}`
  return 'Tuition not listed'
}

export function getUniversityInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase()
}
