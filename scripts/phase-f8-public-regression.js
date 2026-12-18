/*
 * Read-only public-site regression checks for the local FuturePath app.
 * Run this reviewed snippet from DevTools on http://localhost:5173 only,
 * after confirming the running backend targets futurepath_stage4_test.
 * The script omits credentials for its API checks, blocks external Fetch/XHR
 * calls and state-changing requests while navigating the public UI.
 */
(async function runFuturePathPublicRegression() {
  const results = []
  const unexpectedNetwork = []
  const blockedMutations = []
  const blockedExternalRequests = []
  const consoleErrors = []
  const xhrMethods = new WeakMap()
  const originalUrl = `${location.pathname}${location.search}${location.hash}`
  const originalHistoryState = history.state
  const originalFetch = window.fetch
  const originalXhrOpen = XMLHttpRequest.prototype.open
  const originalXhrSend = XMLHttpRequest.prototype.send
  const originalXhrSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader
  const originalFormSubmit = HTMLFormElement.prototype.submit
  const originalSendBeacon = navigator.sendBeacon
  const originalSendBeaconDescriptor = Object.getOwnPropertyDescriptor(navigator, 'sendBeacon')
  const originalConsoleError = console.error
  const captureRuntimeError = () => consoleErrors.push('window error')
  const confirmTarget = window.prompt(
    'Confirm the local backend is using futurepath_stage4_test. Type TEST DATABASE CONFIRMED to continue.'
  )

  if (confirmTarget !== 'TEST DATABASE CONFIRMED') {
    console.info('[FuturePath regression] Stopped before requests.')
    return
  }

  if (location.origin !== 'http://localhost:5173') {
    console.error('[FuturePath regression] Refusing to run outside http://localhost:5173.')
    return
  }

  const apiResource = performance
    .getEntriesByType('resource')
    .map((entry) => {
      try {
        return new URL(entry.name)
      } catch {
        return null
      }
    })
    .find((url) => url?.pathname.startsWith('/api/'))

  if (
    !apiResource ||
    apiResource.protocol !== 'http:' ||
    !['localhost', '127.0.0.1'].includes(apiResource.hostname) ||
    apiResource.port !== '5000'
  ) {
    console.error('[FuturePath regression] Could not identify the expected local API origin; no checks were run.')
    return
  }

  const apiBase = apiResource.origin
  const sleep = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds))
  const record = (area, test, status, details = '') => {
    results.push({ area, test, status, details })
  }
  const listFrom = (payload, key) => {
    if (Array.isArray(payload?.[key])) return payload[key]
    if (Array.isArray(payload?.data?.[key])) return payload.data[key]
    return []
  }
  const queryString = (values) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(values)) {
      if (value !== undefined && value !== null && String(value).trim()) {
        params.set(key, String(value))
      }
    }
    return params.toString()
  }

  async function apiGet(path, expectedStatus = 200) {
    const response = await originalFetch.call(window, `${apiBase}${path}`, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    let payload = null
    try {
      payload = await response.json()
    } catch {
      // Keep a null payload when the response body is not JSON.
    }
    record(
      'API',
      `GET ${path}`,
      response.status === expectedStatus ? 'PASS' : 'FAIL',
      `HTTP ${response.status}`
    )
    return { response, payload }
  }

  async function checkFilter(label, endpoint, key, parameter, value, expectedId, matches) {
    if (!value) {
      record('API filter', label, 'NOT TESTED', 'No matching public record supplies this filter value.')
      return
    }
    const query = queryString({ page: 1, pageSize: 100, [parameter]: value })
    const { response, payload } = await apiGet(`${endpoint}?${query}`)
    const records = listFrom(payload, key)
    const matchingRecord = records.some((item) => item.id === expectedId && (!matches || matches(item)))
    record('API filter', label, response.ok && matchingRecord ? 'PASS' : 'FAIL', `Returned ${records.length} record(s).`)
  }

  const originalConsoleErrorHandler = (...args) => {
    consoleErrors.push('console.error')
    originalConsoleError.apply(console, args)
  }
  console.error = originalConsoleErrorHandler
  window.addEventListener('error', captureRuntimeError)
  window.addEventListener('unhandledrejection', captureRuntimeError)

  window.fetch = function readOnlyFetch(input, options = {}) {
    const method = String(options.method || input?.method || 'GET').toUpperCase()
    let target
    try {
      target = new URL(typeof input === 'string' ? input : input.url, location.href)
    } catch {
      return Promise.reject(new Error('The regression script blocked an invalid request URL.'))
    }
    if (!['GET', 'HEAD'].includes(method)) {
      blockedMutations.push(`${method} ${target.pathname}`)
      return Promise.reject(new Error('Read-only regression checks block state-changing requests.'))
    }
    if (!['localhost', '127.0.0.1'].includes(target.hostname)) {
      blockedExternalRequests.push(`${method} ${target.origin}${target.pathname}`)
      return Promise.reject(new Error('Read-only regression checks block external requests.'))
    }
    return originalFetch.call(window, input, { ...options, credentials: 'omit' }).then((response) => {
      if (response.status >= 400 && ![401, 404].includes(response.status)) {
        unexpectedNetwork.push(`${method} ${target.pathname} HTTP ${response.status}`)
      }
      return response
    })
  }

  XMLHttpRequest.prototype.open = function readOnlyXhrOpen(method, url, ...args) {
    const normalizedMethod = String(method).toUpperCase()
    if (!['GET', 'HEAD'].includes(normalizedMethod)) {
      blockedMutations.push(`${normalizedMethod} ${String(url)}`)
      throw new Error('Read-only regression checks block state-changing requests.')
    }
    let target
    try {
      target = new URL(String(url), location.href)
    } catch {
      throw new Error('Read-only regression checks block an invalid request URL.')
    }
    if (!['localhost', '127.0.0.1'].includes(target.hostname)) {
      blockedExternalRequests.push(`${normalizedMethod} ${target.origin}${target.pathname}`)
      throw new Error('Read-only regression checks block external requests.')
    }
    const result = originalXhrOpen.call(this, method, url, ...args)
    xhrMethods.set(this, normalizedMethod)
    this.withCredentials = false
    return result
  }

  XMLHttpRequest.prototype.setRequestHeader = function readOnlyXhrSetRequestHeader(name, value) {
    if (/^(authorization|cookie|proxy-authorization)$/i.test(String(name))) {
      blockedMutations.push(`XHR ${String(name)} header blocked`)
      return
    }
    return originalXhrSetRequestHeader.call(this, name, value)
  }

  XMLHttpRequest.prototype.send = function readOnlyXhrSend(body = null) {
    const method = xhrMethods.get(this)
    if (!['GET', 'HEAD'].includes(method) || body !== null) {
      blockedMutations.push(`XHR ${method || 'unknown method'} body blocked`)
      throw new Error('Read-only regression checks block XHR mutations and request bodies.')
    }
    this.withCredentials = false
    return originalXhrSend.call(this, null)
  }

  HTMLFormElement.prototype.submit = function readOnlyFormSubmit() {
    blockedMutations.push('native form submission blocked')
  }

  if (typeof originalSendBeacon === 'function') {
    navigator.sendBeacon = function readOnlySendBeacon(url) {
      blockedMutations.push(`sendBeacon ${String(url)}`)
      return false
    }
  }

  const preventSubmit = (event) => {
    event.preventDefault()
    blockedMutations.push('form submission blocked')
  }
  document.addEventListener('submit', preventSubmit, true)

  function routeTo(path) {
    history.replaceState(history.state, '', path)
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
  }

  async function inspectRoute(path, label, expectNotFound = false) {
    routeTo(path)
    await sleep(500)
    const text = document.body?.innerText || ''
    const hasPageContent = text.trim().length > 20 && Boolean(document.querySelector('#root')?.childElementCount)
    const notFoundText = /not found|not available|does not exist/i.test(text)
    const width = document.documentElement.clientWidth || window.innerWidth
    const documentWidth = document.documentElement.scrollWidth
    const noOverflow = documentWidth <= width + 1
    record('Route', label, hasPageContent && (!expectNotFound || notFoundText) ? 'PASS' : 'FAIL', `viewport ${width}px; document ${documentWidth}px${noOverflow ? '' : '; horizontal overflow'}`)
    if (!noOverflow) record('Responsive', `${label} horizontal overflow`, 'FAIL', `${documentWidth}px document at ${width}px viewport`)
    if (expectNotFound && !notFoundText) record('Route', `${label} not-found wording`, 'FAIL', 'Expected an unavailable or not-found message.')
    return text
  }

  async function checkUiSearch(path, selector, query, label) {
    if (!query) {
      record('UI search', label, 'NOT TESTED', 'No published record supplies a search value.')
      return
    }
    routeTo(path)
    await sleep(700)
    const input = document.querySelector(selector)
    if (!(input instanceof HTMLInputElement)) {
      record('UI search', label, 'FAIL', 'Search input was not found.')
      return
    }
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    if (!valueSetter) {
      record('UI search', label, 'FAIL', 'Could not set the input through the native value setter.')
      return
    }
    valueSetter.call(input, query)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(700)
    const visibleText = (document.body?.innerText || '').toLowerCase()
    record('UI search', label, visibleText.includes(query.toLowerCase()) ? 'PASS' : 'FAIL', 'Searched using text from a public record; no form was submitted.')
  }

  try {
    const countryResult = await apiGet('/api/countries')
    const countries = listFrom(countryResult.payload, 'countries')
    record('API', 'Active countries response shape', countryResult.response.ok && Array.isArray(countryResult.payload?.countries) ? 'PASS' : 'FAIL', `${countries.length} record(s).`)

    const catalogs = [
      { name: 'Courses', endpoint: '/api/courses', key: 'courses', detail: '/api/courses/', searchField: 'title' },
      { name: 'Universities', endpoint: '/api/universities', key: 'universities', detail: '/api/universities/', searchField: 'name' },
      { name: 'Visas', endpoint: '/api/visas', key: 'visas', detail: '/api/visas/', searchField: 'name' },
      { name: 'Scholarships', endpoint: '/api/scholarships', key: 'scholarships', detail: '/api/scholarships/', searchField: 'name' },
    ]
    const catalogData = {}

    for (const catalog of catalogs) {
      const list = await apiGet(`${catalog.endpoint}?page=1&pageSize=100`)
      const records = listFrom(list.payload, catalog.key)
      catalogData[catalog.name] = records
      record('Catalog', `${catalog.name} public list shape`, list.response.ok && Array.isArray(list.payload?.[catalog.key]) ? 'PASS' : 'FAIL', `${records.length} record(s).`)
      const nonPublished = records.filter((item) => item.status && item.status !== 'PUBLISHED')
      record('Visibility', `${catalog.name} public results are published`, nonPublished.length === 0 ? 'PASS' : 'FAIL', `${nonPublished.length} non-published record(s) returned.`)

      const page = await apiGet(`${catalog.endpoint}?page=1&pageSize=1`)
      record('Pagination', `${catalog.name} metadata`, page.response.ok && Number.isInteger(page.payload?.pagination?.page) ? 'PASS' : 'FAIL', page.payload?.pagination ? 'Pagination metadata present.' : 'Pagination metadata missing.')

      if (records.length) {
        const first = records[0]
        const detail = await apiGet(`${catalog.detail}${encodeURIComponent(first.id)}`)
        const detailKey = catalog.name === 'Courses' ? 'course' : catalog.name === 'Universities' ? 'university' : catalog.name === 'Visas' ? 'visa' : 'scholarship'
        record('Detail API', `${catalog.name} published detail`, detail.response.ok && Boolean(detail.payload?.[detailKey]) ? 'PASS' : 'FAIL', `HTTP ${detail.response.status}.`)
        const invalid = await apiGet(`${catalog.detail}phase-f8-invalid-id`, 404)
        record('Detail API', `${catalog.name} invalid ID returns 404`, invalid.response.status === 404 ? 'PASS' : 'FAIL', `HTTP ${invalid.response.status}.`)

        const searchValue = String(first[catalog.searchField] || '').trim().slice(0, 24)
        const searchQuery = queryString({ q: searchValue, page: 1, pageSize: 100 })
        const search = await apiGet(`${catalog.endpoint}?${searchQuery}`)
        const searchRecords = listFrom(search.payload, catalog.key)
        record('Search API', `${catalog.name} search`, search.response.ok && searchRecords.some((item) => item.id === first.id) ? 'PASS' : 'FAIL', searchValue ? `Query derived from a published record.` : 'No searchable value.')

        if (first.status && first.status !== 'PUBLISHED') record('Visibility', `${catalog.name} public list excludes non-published records`, 'FAIL', 'A non-published status was returned.')
      } else {
        record('Detail API', `${catalog.name} positive detail`, 'NOT TESTED', 'No published record was returned.')
        record('Detail API', `${catalog.name} invalid ID`, 'NOT TESTED', 'No positive detail record was available for comparison.')
        record('Search API', `${catalog.name} search`, 'NOT TESTED', 'No published record was returned.')
      }
    }

    const course = catalogData.Courses?.[0]
    if (course?.countryId) await checkFilter('Course country filter', '/api/courses', 'courses', 'countryId', course.countryId, course.id, (item) => item.countryId === course.countryId)
    else record('API filter', 'Course country filter', 'NOT TESTED', 'No course with a country was returned.')
    if (course?.category) await checkFilter('Course category filter', '/api/courses', 'courses', 'category', course.category, course.id, (item) => item.category === course.category)
    else record('API filter', 'Course category filter', 'NOT TESTED', 'No course category was returned.')
    if (course?.subject) await checkFilter('Course subject filter', '/api/courses', 'courses', 'subject', course.subject, course.id, (item) => item.subject === course.subject)
    else record('API filter', 'Course subject filter', 'NOT TESTED', 'No course subject was returned.')
    const relatedUniversityId = course?.universities?.[0]?.university?.id
    if (relatedUniversityId) await checkFilter('Course university filter', '/api/courses', 'courses', 'universityId', relatedUniversityId, course.id)
    else record('API filter', 'Course university filter', 'NOT TESTED', 'No course-university relationship was returned.')

    const university = catalogData.Universities?.[0]
    if (university?.countryId) await checkFilter('University country filter', '/api/universities', 'universities', 'countryId', university.countryId, university.id, (item) => item.countryId === university.countryId)
    else record('API filter', 'University country filter', 'NOT TESTED', 'No published university with a country was returned.')
    for (const sortBy of ['ranking', 'name', 'recent']) {
      const sort = await apiGet(`/api/universities?${queryString({ sortBy, page: 1, pageSize: 10 })}`)
      record('University sorting', `sortBy=${sortBy}`, sort.response.ok ? 'PASS' : 'FAIL', `HTTP ${sort.response.status}.`)
    }

    const visa = catalogData.Visas?.[0]
    if (visa?.countryId) await checkFilter('Visa country filter', '/api/visas', 'visas', 'countryId', visa.countryId, visa.id, (item) => item.countryId === visa.countryId)
    else record('API filter', 'Visa country filter', 'NOT TESTED', 'No published visa with a country was returned.')
    if (visa?.category) await checkFilter('Visa category filter', '/api/visas', 'visas', 'category', visa.category, visa.id, (item) => item.category === visa.category)
    else record('API filter', 'Visa category filter', 'NOT TESTED', 'No visa category was returned.')

    const scholarship = catalogData.Scholarships?.[0]
    if (scholarship?.fundingType) await checkFilter('Scholarship funding filter', '/api/scholarships', 'scholarships', 'fundingType', scholarship.fundingType, scholarship.id, (item) => item.fundingType === scholarship.fundingType)
    else record('API filter', 'Scholarship funding filter', 'NOT TESTED', 'No published funding type was returned.')
    if (scholarship) {
      const applicationUrl = scholarship.applicationUrl
      let safeUrl = !applicationUrl
      try {
        if (applicationUrl) safeUrl = ['http:', 'https:'].includes(new URL(applicationUrl).protocol)
      } catch {
        safeUrl = false
      }
      record('Scholarship link', 'Provider application URL uses HTTP(S)', safeUrl ? 'PASS' : 'FAIL', applicationUrl ? 'URL scheme checked; destination not opened.' : 'No provider URL published.')
    }

    const agencyResponse = await apiGet('/api/agency/public')
    const agencies = listFrom(agencyResponse.payload, 'agencies')
    record('Agency visibility', 'Public agency list shape and approved-only status', agencyResponse.response.ok && agencies.every((agency) => agency.verificationStatus === 'APPROVED') ? 'PASS' : 'FAIL', `${agencies.length} approved record(s).`)
    await apiGet('/api/agency/mine', 401)
    await apiGet('/api/admin/dashboard/summary?period=30', 401)

    const activeCountryIds = new Set(countries.map((country) => country.id))
    const countryLinked = [
      ...(catalogData.Courses || []).map((item) => item.countryId),
      ...(catalogData.Universities || []).map((item) => item.countryId),
      ...(catalogData.Visas || []).map((item) => item.countryId),
      ...(catalogData.Scholarships || []).flatMap((item) => (item.countries || []).map((relation) => relation.country?.id || relation.countryId).filter(Boolean)),
    ].filter(Boolean)
    record('Visibility', 'Published country records use active-country IDs', countryLinked.every((id) => activeCountryIds.has(id)) ? 'PASS' : 'FAIL', `${countryLinked.length} country-linked catalog record(s) compared with the active-country list.`)

    const visaDetail = visa ? await apiGet(`/api/visas/${encodeURIComponent(visa.id)}`) : null
    if (visaDetail?.response.ok) {
      const requirements = visaDetail.payload?.visa?.requirements || []
      const steps = visaDetail.payload?.visa?.steps || []
      const ordered = steps.every((step, index) => index === 0 || Number(steps[index - 1].sortOrder) <= Number(step.sortOrder))
      record('Visa detail', 'Requirements/documents and ordered steps', ordered ? 'PASS' : 'FAIL', `${requirements.filter((item) => item.kind === 'REQUIREMENT').length} requirement(s), ${requirements.filter((item) => item.kind === 'DOCUMENT').length} document(s), ${steps.length} ordered step(s).`)
    } else {
      record('Visa detail', 'Requirements/documents and ordered steps', 'NOT TESTED', 'No published visa detail was available.')
    }

    const routes = [
      ['/', 'Home'], ['/countries', 'Countries'], ['/courses', 'Courses'],
      ['/universities', 'Universities'], ['/visas', 'Visas'], ['/scholarships', 'Scholarships'],
      ['/agencies', 'Agencies'], ['/eligibility', 'Eligibility checker'], ['/compare', 'Country comparison'],
      ['/stories', 'Stories'], ['/report', 'Report scam'], ['/login', 'Login'],
      ['/register', 'Sign up'], ['/agency/application-status', 'Agency application status'],
    ]
    if (course) routes.push([`/courses/${encodeURIComponent(course.id)}`, 'Course detail'], [`/courses/${encodeURIComponent(course.id)}/apply`, 'Course application guidance'])
    if (university) routes.push([`/universities/${encodeURIComponent(university.id)}`, 'University detail'])
    if (visa) routes.push([`/visas/${encodeURIComponent(visa.id)}`, 'Visa detail'])
    if (scholarship) routes.push([`/scholarships/${encodeURIComponent(scholarship.id)}`, 'Scholarship detail'], [`/scholarships/${encodeURIComponent(scholarship.id)}/apply`, 'Scholarship application guidance'])
    if (agencies[0]) routes.push([`/agencies/${encodeURIComponent(agencies[0].id)}`, 'Agency profile'], [`/agencies/${encodeURIComponent(agencies[0].id)}/contact`, 'Agency enquiry form'])
    let eligibilityText = ''
    for (const [path, label] of routes) {
      const pageText = await inspectRoute(path, label)
      if (path === '/eligibility') eligibilityText = pageText
    }

    await checkUiSearch('/countries', '[aria-label="Search countries"]', countries[0]?.name, 'Country name search')
    await checkUiSearch('/courses', '[aria-label="Search courses by name or subject"]', course?.title, 'Course name search')
    await checkUiSearch('/universities', '[aria-label="Search universities by name"]', university?.name, 'University name search')
    await checkUiSearch('/visas', '[aria-label="Search visas"]', visa?.name, 'Visa name search')
    await checkUiSearch('/scholarships', '[aria-label="Search scholarships"]', scholarship?.name, 'Scholarship name search')
    await checkUiSearch('/agencies', '#agency-search', agencies[0]?.name, 'Agency name search')

    routeTo('/countries')
    await sleep(700)
    const countryName = countries[0]?.name
    const countryId = countries[0]?.id
    if (countryName && countryId) {
      const links = [...document.querySelectorAll('a[href]')].map((link) => link.getAttribute('href') || '')
      const linkChecks = [
        links.some((href) => href.includes(`/courses?countryId=${encodeURIComponent(countryId)}`)),
        links.some((href) => href.includes(`/universities?countryId=${encodeURIComponent(countryId)}`)),
        links.some((href) => href.includes(`/visas?country=${encodeURIComponent(countryName)}`)),
        links.some((href) => href.includes(`/scholarships?countryId=${encodeURIComponent(countryId)}`)),
      ]
      record('Country navigation', 'Country links carry filters to all public catalogs', linkChecks.every(Boolean) ? 'PASS' : 'FAIL', `${linkChecks.filter(Boolean).length}/4 links found.`)
    } else {
      record('Country navigation', 'Country links carry filters to all public catalogs', 'NOT TESTED', 'No active country was returned.')
    }
    await inspectRoute('/__phase-f8-unknown-route__', 'Unknown route', true)
    for (const [path, label] of [
      ['/courses/phase-f8-invalid-id', 'Invalid course ID'],
      ['/universities/phase-f8-invalid-id', 'Invalid university ID'],
      ['/visas/phase-f8-invalid-id', 'Invalid visa ID'],
      ['/scholarships/phase-f8-invalid-id', 'Invalid scholarship ID'],
    ]) await inspectRoute(path, label, true)

    record('Eligibility wording', 'No fabricated match percentages or country claims', !/you qualify for|\b\d{2,3}%\b|post-study work up to|3-year pgwp|graduate route visa/i.test(eligibilityText) ? 'PASS' : 'FAIL', 'Checked the rendered eligibility page.')
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth
    record('Responsive', `Current viewport ${viewportWidth}px`, [375, 768, 1440].includes(viewportWidth) ? 'PASS' : 'NOT TESTED', 'Run the snippet again at each requested DevTools viewport width.')
  } catch (error) {
    record('Script', 'Unexpected verification error', 'FAIL', error?.message || 'Unknown error.')
  } finally {
    history.replaceState(originalHistoryState, '', originalUrl)
    window.dispatchEvent(new PopStateEvent('popstate', { state: originalHistoryState }))
    await sleep(200)
    window.fetch = originalFetch
    XMLHttpRequest.prototype.open = originalXhrOpen
    XMLHttpRequest.prototype.send = originalXhrSend
    XMLHttpRequest.prototype.setRequestHeader = originalXhrSetRequestHeader
    HTMLFormElement.prototype.submit = originalFormSubmit
    if (typeof originalSendBeacon === 'function') {
      if (originalSendBeaconDescriptor) {
        Object.defineProperty(navigator, 'sendBeacon', originalSendBeaconDescriptor)
      } else {
        delete navigator.sendBeacon
      }
    }
    console.error = originalConsoleError
    window.removeEventListener('error', captureRuntimeError)
    window.removeEventListener('unhandledrejection', captureRuntimeError)
    document.removeEventListener('submit', preventSubmit, true)
  }

  record(
    'Safety',
    'State-changing requests',
    blockedMutations.length ? 'BLOCKED' : 'PASS',
    blockedMutations.length
      ? `${blockedMutations.length} attempted mutation(s) were intercepted.`
      : 'Fetch, XHR, beacon, and form submission guards were active; no mutation was attempted.'
  )
  record(
    'Safety',
    'External requests',
    blockedExternalRequests.length ? 'BLOCKED' : 'PASS',
    blockedExternalRequests.length
      ? `${blockedExternalRequests.length} external request(s) were intercepted.`
      : 'Fetch and XHR requests were restricted to local hosts.'
  )

  const counts = results.reduce((totals, result) => {
    totals[result.status] = (totals[result.status] || 0) + 1
    return totals
  }, {})
  console.table(results)
  console.info('[FuturePath regression] Summary', {
    total: results.length,
    counts,
    unexpectedNetwork,
    blockedMutations,
    blockedExternalRequests,
    consoleErrorCount: consoleErrors.length,
    viewport: document.documentElement.clientWidth || window.innerWidth,
  })
})()
