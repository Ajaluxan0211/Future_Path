export const ACTION_RESOURCE_TYPES = Object.freeze({
  'agency.verification.approve': 'AGENCY',
  'agency.verification.reject': 'AGENCY',
  'agency.document.read': 'AGENCY_DOCUMENT',
  'enquiry.status.change': 'AGENCY_ENQUIRY',
  'scam_report.status.change': 'SCAM_REPORT',
  'scam_report.priority.change': 'SCAM_REPORT',
  'scam_report.note.change': 'SCAM_REPORT',
  'country.create': 'COUNTRY',
  'country.update': 'COUNTRY',
  'country.status.change': 'COUNTRY',
  'country.deactivate': 'COUNTRY',
  'university.create': 'UNIVERSITY',
  'university.update': 'UNIVERSITY',
  'university.archive': 'UNIVERSITY',
  'course.create': 'COURSE',
  'course.update': 'COURSE',
  'course.archive': 'COURSE',
  'visa.create': 'VISA',
  'visa.update': 'VISA',
  'visa.archive': 'VISA',
  'scholarship.create': 'SCHOLARSHIP',
  'scholarship.update': 'SCHOLARSHIP',
  'scholarship.archive': 'SCHOLARSHIP',
  'story.update': 'STORY',
  'story.delete': 'STORY',
})

export const AUDIT_ACTIONS = Object.freeze(Object.keys(ACTION_RESOURCE_TYPES))
export const AUDIT_RESOURCE_TYPES = Object.freeze([...new Set(Object.values(ACTION_RESOURCE_TYPES))])
export const AUDIT_OUTCOMES = Object.freeze(['SUCCEEDED', 'FAILED', 'DENIED'])
export const AUDIT_PAGE_SIZES = Object.freeze([25, 50, 100])
const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000
const METADATA_LABELS = Object.freeze({
  previousStatus: 'Previous status',
  newStatus: 'New status',
  previousPriority: 'Previous priority',
  newPriority: 'New priority',
  changedFields: 'Changed field names',
  previousFeatured: 'Previously featured',
  newFeatured: 'Now featured',
  adminNoteChanged: 'Administrator note changed',
  noteChanged: 'Note changed',
  documentType: 'Document type',
  status: 'Initial status',
})

export function formatAuditAction(action) {
  if (!Object.hasOwn(ACTION_RESOURCE_TYPES, action)) return 'Unrecognized action'
  return action
    .split('.')
    .map((part) => part.replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase()))
    .join(' · ')
}

export function formatAuditResourceType(resourceType) {
  if (!AUDIT_RESOURCE_TYPES.includes(resourceType)) return 'Unrecognized'
  return resourceType.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase())
}

function parseLocalDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be a valid calendar date.`)
  }
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`${label} must be a valid calendar date.`)
  }
  const date = new Date(0)
  date.setHours(0, 0, 0, 0)
  date.setFullYear(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error(`${label} must be a valid calendar date.`)
  }
  return date
}

export function localCalendarRangeToIso(fromDate, inclusiveToDate, now = new Date()) {
  if (!fromDate && !inclusiveToDate) return { from: '', to: '' }
  if (!fromDate || !inclusiveToDate) throw new Error('Choose both a start date and an end date.')

  const from = parseLocalDate(fromDate, 'Start date')
  const toExclusive = parseLocalDate(inclusiveToDate, 'End date')
  toExclusive.setDate(toExclusive.getDate() + 1)
  if (from >= toExclusive) throw new Error('Start date must be on or before the end date.')
  if (toExclusive.getTime() > now.getTime()) {
    throw new Error('Choose an end date before today; the API does not accept future date bounds.')
  }
  if (toExclusive.getTime() - from.getTime() > MAX_RANGE_MS) {
    throw new Error('The selected date range cannot exceed 366 days.')
  }
  return { from: from.toISOString(), to: toExclusive.toISOString() }
}

export function validateAuditFilters(filters, now = new Date()) {
  const { action, resourceType, outcome, actorUserId, resourceId, pageSize, fromDate, toDate } = filters
  if (action && !Object.hasOwn(ACTION_RESOURCE_TYPES, action)) return 'Choose a supported audit action.'
  if (resourceType && !AUDIT_RESOURCE_TYPES.includes(resourceType)) return 'Choose a supported resource type.'
  if (action && resourceType && ACTION_RESOURCE_TYPES[action] !== resourceType) {
    return 'The selected action does not apply to the selected resource type.'
  }
  if (outcome && !AUDIT_OUTCOMES.includes(outcome)) return 'Choose a supported outcome.'
  if (actorUserId && !/^[A-Za-z0-9_-]{1,128}$/.test(actorUserId)) {
    return 'Administrator ID must use letters, numbers, underscores or hyphens, up to 128 characters.'
  }
  if (
    resourceId &&
    (resourceId.length > 128 || resourceId.trim() !== resourceId || [...resourceId].some((character) => {
      const code = character.codePointAt(0)
      return code < 0x20 || code === 0x7f
    }))
  ) return 'Resource ID must be 1–128 characters without surrounding whitespace or control characters.'
  if (!AUDIT_PAGE_SIZES.includes(Number(pageSize))) return 'Choose a page size of 25, 50 or 100.'

  try {
    localCalendarRangeToIso(fromDate, toDate, now)
  } catch (error) {
    return error.message
  }
  return ''
}

export function buildAuditQuery(filters, cursor = null, now = new Date()) {
  const validationError = validateAuditFilters(filters, now)
  if (validationError) throw new Error(validationError)

  const query = new URLSearchParams()
  if (actionValue(filters.action)) query.set('action', filters.action)
  if (filters.actorUserId) query.set('actorUserId', filters.actorUserId)
  if (filters.resourceType) query.set('resourceType', filters.resourceType)
  if (filters.resourceId) query.set('resourceId', filters.resourceId)
  if (filters.outcome) query.set('outcome', filters.outcome)
  const range = localCalendarRangeToIso(filters.fromDate, filters.toDate, now)
  if (range.from) {
    query.set('from', range.from)
    query.set('to', range.to)
  }
  query.set('pageSize', String(filters.pageSize))
  if (cursor) query.set('cursor', cursor)
  return query.toString()
}

function actionValue(action) {
  return Object.hasOwn(ACTION_RESOURCE_TYPES, action)
}

export function getApprovedMetadataEntries(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return []
  return Object.entries(metadata)
    .filter(([key]) => Object.hasOwn(METADATA_LABELS, key))
    .map(([key, value]) => {
      let displayValue = null
      if (key === 'changedFields' && Array.isArray(value) && value.every((item) => typeof item === 'string')) {
        displayValue = value.length ? value.join(', ') : 'No fields changed'
      } else if (typeof value === 'boolean') {
        displayValue = value ? 'Yes' : 'No'
      } else if (typeof value === 'string' && value.length <= 100) {
        displayValue = value
      }
      return displayValue === null ? null : { key, label: METADATA_LABELS[key], value: displayValue }
    })
    .filter(Boolean)
}

export function shortAuditIdentifier(value, visibleLength = 14) {
  if (typeof value !== 'string' || value.length <= visibleLength) return value || 'Not available'
  return `${value.slice(0, visibleLength)}…`
}
