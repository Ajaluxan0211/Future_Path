import API_URL from '../../config/api'

const GENERIC_ERROR = 'Course information could not be loaded. Please retry.'

export async function requestCourseData(path, options = {}) {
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
        ? 'This course is not available or is no longer publicly listed.'
        : GENERIC_ERROR,
    )
    error.status = response.status
    throw error
  }

  return body
}

export function formatAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return ''
  return amount.toLocaleString('en', { maximumFractionDigits: 2 })
}

export function formatTuition(course) {
  if (course?.tuitionAmount === null || course?.tuitionAmount === undefined) {
    return 'Tuition not listed'
  }

  const amount = formatAmount(course.tuitionAmount)
  if (!amount) return 'Tuition not listed'
  return [course.tuitionCurrency, amount].filter(Boolean).join(' ')
}

export function formatTuitionPeriod(period) {
  if (period === 'YEAR') return 'per year'
  if (period === 'SEMESTER') return 'per semester'
  if (period === 'TOTAL') return 'total program tuition'
  return ''
}

export function formatCourseTuition(course) {
  const tuition = formatTuition(course)
  const period = formatTuitionPeriod(course?.tuitionPeriod)
  return period ? `${tuition} · ${period}` : tuition
}

export function formatDuration(course) {
  const min = course?.durationMin == null ? null : Number(course.durationMin)
  const max = course?.durationMax == null ? null : Number(course.durationMax)
  if (min === null && max === null) return 'Duration not listed'

  const first = min ?? max
  const last = max ?? min
  if (!Number.isFinite(first) || !Number.isFinite(last)) return 'Duration not listed'

  const format = (value) => value.toLocaleString('en', { maximumFractionDigits: 2 })
  const range = first === last ? format(first) : `${format(first)}–${format(last)}`
  const unit = String(course?.durationUnit || '').toLowerCase()
  const pluralUnit = unit && first === 1 && last === 1 ? unit : `${unit}${unit ? 's' : ''}`
  return [range, pluralUnit].filter(Boolean).join(' ')
}

export function getCourseUniversities(course) {
  return (course?.universities || [])
    .map((relation) => relation?.university)
    .filter((university) => university?.id && university?.name)
}

export function getCourseUniversityNames(course) {
  return getCourseUniversities(course).map((university) => university.name)
}

export function toCourseApplicationView(course) {
  return {
    id: course.id,
    title: course.title,
    university: getCourseUniversityNames(course).join(', ') || 'University information not listed',
    country: course.country?.name || 'Country information not listed',
    category: course.category || 'Category not listed',
    subject: course.subject || 'Subject not listed',
    duration: formatDuration(course),
    tuition: formatTuition(course),
    tuitionPeriod: formatTuitionPeriod(course.tuitionPeriod),
    englishRequirement: course.englishRequirement || 'English requirement not listed',
    intake: course.intake || '',
  }
}
