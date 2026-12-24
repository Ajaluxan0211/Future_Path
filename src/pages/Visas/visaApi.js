import API_URL from '../../config/api'

const GENERIC_ERROR = 'Visa information could not be loaded. Please try again.'

export async function requestVisaData(path, options = {}) {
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
        ? 'This visa is not available or is no longer publicly listed.'
        : GENERIC_ERROR,
    )
    error.status = response.status
    throw error
  }

  return body
}

export function buildVisaQuery(filters = {}) {
  const params = new URLSearchParams()

  for (const key of ['q', 'countryId', 'category', 'page', 'pageSize']) {
    const value = filters[key]
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params.set(key, String(value).trim())
    }
  }

  return params.toString()
}

export function getVisas(filters = {}, options = {}) {
  const query = buildVisaQuery(filters)
  return requestVisaData(`/api/visas${query ? `?${query}` : ''}`, options)
}

export function getVisa(id, options = {}) {
  return requestVisaData(`/api/visas/${encodeURIComponent(id)}`, options)
}

export function getActiveCountries(options = {}) {
  return requestVisaData('/api/countries', options)
}

export function formatVisaFee(visa) {
  if (visa?.feeAmount === null || visa?.feeAmount === undefined || !visa?.feeCurrency) {
    return ''
  }

  const amount = Number(visa.feeAmount)
  if (!Number.isFinite(amount)) return ''

  return `${visa.feeCurrency} ${amount.toLocaleString('en', { maximumFractionDigits: 2 })}`
}

export function formatProcessingTime(visa) {
  const unitLabels = { DAY: 'day', WEEK: 'week', MONTH: 'month' }
  const unit = unitLabels[visa?.processingUnit]
  if (!unit) return ''

  const minimum = visa?.processingMin == null ? null : Number(visa.processingMin)
  const maximum = visa?.processingMax == null ? null : Number(visa.processingMax)
  if (minimum === null && maximum === null) return ''
  if ((minimum !== null && !Number.isFinite(minimum)) || (maximum !== null && !Number.isFinite(maximum))) return ''

  const format = (value) => `${value.toLocaleString('en')} ${unit}${value === 1 ? '' : 's'}`
  if (minimum !== null && maximum !== null) {
    return minimum === maximum ? format(minimum) : `${format(minimum)} – ${format(maximum)}`
  }
  return minimum !== null ? `From ${format(minimum)}` : `Up to ${format(maximum)}`
}
