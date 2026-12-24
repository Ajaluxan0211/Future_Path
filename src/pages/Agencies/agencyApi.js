import API_BASE_URL from '../../config/api'

const GENERIC_ERROR = 'Agency information could not be loaded. Please try again.'

async function requestAgencyData(path, options = {}) {
  const { credentials = 'omit', headers = {}, ...requestOptions } = options
  let response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...requestOptions,
      credentials,
      ...(credentials === 'include' ? { cache: 'no-store' } : {}),
      headers: {
        Accept: 'application/json',
        ...headers,
      },
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error(GENERIC_ERROR, { cause: error })
  }

  const body = await response.json().catch(() => null)
  if (!response.ok || body?.success === false) {
    const messages = {
      400: 'Please review the required information and try again.',
      401: 'Your login session could not be verified. Please refresh your login session and try again.',
      403: 'This account cannot submit an agency enquiry while signed in.',
      404: 'This approved agency is no longer available.',
      429: 'Too many enquiries were submitted recently. Please wait a little before trying again.',
    }
    const error = new Error(messages[response.status] || GENERIC_ERROR)
    error.status = response.status
    throw error
  }

  return body
}

export async function getPublicAgencies(options = {}) {
  const body = await requestAgencyData('/api/agency/public', options)
  return Array.isArray(body?.agencies) ? body.agencies : []
}

export async function getPublicAgency(id, options = {}) {
  const agencies = await getPublicAgencies(options)
  const agency = agencies.find((item) => (
    String(item.id) === String(id)
    && String(item.verificationStatus).toUpperCase() === 'APPROVED'
  ))

  if (!agency) {
    const error = new Error('This approved agency could not be found.')
    error.status = 404
    throw error
  }

  return agency
}

export function submitAgencyEnquiry(agencyId, enquiry, options = {}) {
  return requestAgencyData(`/api/agencies/${encodeURIComponent(agencyId)}/enquiries`, {
    ...options,
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    body: JSON.stringify(enquiry),
  })
}
