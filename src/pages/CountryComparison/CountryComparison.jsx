
import { useEffect, useMemo, useState } from 'react'
import { Check, Globe, X, LoaderCircle, RefreshCw } from 'lucide-react'
import API_BASE_URL from '../../config/api'

// Backend API
const API_URL = `${API_BASE_URL}/api/countries/comparison`

// Automatically import country images from assets/countries
const countryImageFiles = import.meta.glob(
  '../../assets/countries/*',
  {
    eager: true,
    query: '?url',
    import: 'default',
  }
)

// Convert imported images into a filename lookup
const countryImages = Object.entries(countryImageFiles).reduce(
  (result, [path, imageUrl]) => {
    const filename = path
      .split('/')
      .pop()
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')

    result[filename] = imageUrl
    return result
  },
  {}
)

// Normalize names for image matching
function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

// Get a country's image
function getCountryImage(country) {
  if (!country) return null

  const image = country.image

  // Use a complete URL or public path directly
  if (
    image &&
    (image.startsWith('http://') ||
      image.startsWith('https://') ||
      image.startsWith('/'))
  ) {
    return image
  }

  // Match database image filename, country name or code
  const possibleNames = [
    image,
    country.name,
    country.code,
  ]
    .filter(Boolean)
    .map(normalize)

  for (const name of possibleNames) {
    if (countryImages[name]) {
      return countryImages[name]
    }
  }

  return null
}

// Display missing values consistently
function displayValue(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return 'Not specified'
  }

  if (Array.isArray(value)) {
    return value.length ? value.join(', ') : 'Not specified'
  }

  return value
}

// Format tuition fees
function getTuition(country) {
  const minimum = Number(country.tuitionMin || 0)
  const maximum = Number(country.tuitionMax || 0)
  const currency = country.tuitionCurrency || 'USD'

  if (!minimum && !maximum) {
    return 'Not specified'
  }

  const formatNumber = (number) =>
    new Intl.NumberFormat('en-US').format(number)

  return `${formatNumber(minimum)} – ${formatNumber(maximum)} ${currency} / year`
}

// Comparison sections
const comparisonSections = [
  {
    title: 'Education',
    rows: [
      {
        label: 'Average Tuition / Year',
        getValue: (country) => getTuition(country),
      },
      {
        label: 'Universities Listed',
        getValue: (country) => country.universities,
      },
      {
        label: 'Scholarships Available',
        getValue: (country) => country.scholarships,
      },
      {
        label: 'Popular Courses',
        getValue: (country) => country.popularCourses,
      },
      {
        label: 'Education Approval',
        getValue: (country) =>
          country.approval !== undefined
            ? `${country.approval}%`
            : undefined,
      },
    ],
  },
  {
    title: 'Visa & Immigration',
    rows: [
      {
        label: 'Visa Fee',
        getValue: (country) => country.visaFee,
      },
      {
        label: 'Processing Time',
        getValue: (country) => country.processingTime,
      },
      {
        label: 'Available Visa Types',
        getValue: (country) => country.visas,
      },
      {
        label: 'Post-Study Work',
        getValue: (country) => country.postStudyWork,
      },
      {
        label: 'PR Pathway',
        getValue: (country) => country.prPathway,
      },
    ],
  },
  {
    title: 'Living & Career',
    rows: [
      {
        label: 'Cost of Living',
        getValue: (country) => country.costOfLiving,
      },
      {
        label: 'Popular Opportunities',
        getValue: (country) => country.tags,
      },
      {
        label: 'Region',
        getValue: (country) => country.region,
      },
    ],
  },
]

export default function CountryComparison() {
  const [countries, setCountries] = useState([])
  const [selectedCountriesState, setSelectedCountries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Fetch active countries from the backend
  const fetchCountries = async () => {
    try {
      const response = await fetch(API_URL)

      if (!response.ok) {
        throw new Error('Unable to load countries.')
      }

      const data = await response.json()

      if (!data.success) {
        throw new Error(
          data.message || 'Failed to load countries.'
        )
      }

      setCountries(data.countries || [])
      setError('')
    } catch (err) {
      console.error('Country comparison error:', err)
      setError(
        err.message || 'Something went wrong while loading countries.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    fetch(API_URL, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load countries.')
        return response.json()
      })
      .then((data) => {
        if (!data.success) {
          throw new Error(data.message || 'Failed to load countries.')
        }
        if (!active) return
        setCountries(data.countries || [])
        setError('')
      })
      .catch((err) => {
        if (active && err.name !== 'AbortError') {
          console.error('Country comparison error:', err)
          setError(err.message || 'Something went wrong while loading countries.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [])

  const selectedCountries = selectedCountriesState.filter((selected) =>
    countries.some((country) => country.id === selected.id)
  )

  const refreshCountries = () => {
    setLoading(true)
    setError('')
    fetchCountries()
  }

  // Toggle one country at a time
  const toggleCountry = (country) => {
    setSelectedCountries((previous) => {
      const availableSelection = previous.filter((selected) =>
        countries.some((item) => item.id === selected.id)
      )
      const alreadySelected = availableSelection.some(
        (item) => item.id === country.id
      )

      if (alreadySelected) {
        return availableSelection.filter(
          (item) => item.id !== country.id
        )
      }

      if (availableSelection.length >= 5) {
        return availableSelection
      }

      return [...availableSelection, country]
    })
  }

  // Clear selected countries
  const clearSelection = () => {
    setSelectedCountries([])
  }

  const limitReached = selectedCountries.length >= 5

  const hasSelectedCountries = selectedCountries.length > 0

  const selectedIds = useMemo(
    () => new Set(selectedCountries.map((country) => country.id)),
    [selectedCountries]
  )

  return (
    <div className="min-h-screen bg-[#F0F7F4] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1390px]">

        {/* Page heading */}
        <header className="mb-7">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
            FuturePath
          </p>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Compare countries side by side
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
            Compare tuition fees, visa requirements, living costs
            and career opportunities to find your ideal destination.
          </p>
        </header>

        {/* Country selection card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Select countries
              </h2>

              <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                Select up to 5 countries to compare.
              </p>
            </div>

            <span className="rounded-full bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 sm:text-sm">
              {selectedCountries.length} / 5 selected
            </span>
          </div>

          {/* Loading */}
          {loading && (
            <div className="flex min-h-32 items-center justify-center gap-3 text-sm text-slate-500">
              <LoaderCircle className="animate-spin" size={20} />
              Loading countries...
            </div>
          )}

          {/* Error */}
          {!loading && error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-center">
              <p className="text-sm font-medium text-red-700">
                {error}
              </p>

              <button
                type="button"
                onClick={refreshCountries}
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <RefreshCw size={15} />
                Try again
              </button>
            </div>
          )}

          {/* No active countries */}
          {!loading && !error && countries.length === 0 && (
            <div className="flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 text-center">
              <Globe size={30} className="mb-3 text-slate-400" />

              <h3 className="text-sm font-semibold text-slate-700">
                No active countries available
              </h3>

              <p className="mt-1 text-xs text-slate-500">
                Countries will appear here when an administrator activates them.
              </p>
            </div>
          )}

          {/* Compact country selection list */}
          {!loading && !error && countries.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {countries.map((country) => {
                const selected = selectedIds.has(country.id)
                const image = getCountryImage(country)

                return (
                  <button
                    key={country.id}
                    type="button"
                    onClick={() => toggleCountry(country)}
                    disabled={!selected && limitReached}
                    aria-pressed={selected}
                    className={`relative flex min-h-[78px] items-center gap-3 rounded-xl border p-2.5 text-left transition-all ${
                      selected
                        ? 'border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white hover:border-emerald-400 hover:bg-slate-50'
                    } ${
                      !selected && limitReached
                        ? 'cursor-not-allowed opacity-50'
                        : 'cursor-pointer'
                    }`}
                  >
                    {/* Country thumbnail */}
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-emerald-50">
                      {image ? (
                        <img
                          src={image}
                          alt={country.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                          onError={(event) => {
                            event.currentTarget.style.display = 'none'
                          }}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-2xl">
                          {country.flag || '🌍'}
                        </div>
                      )}
                    </div>

                    {/* Country details */}
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {country.name}
                      </h3>

                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {country.code} · {country.region}
                      </p>

                      <p
                        className={`mt-1 text-[11px] font-semibold ${
                          selected
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {selected
                          ? 'Selected'
                          : limitReached
                            ? 'Selection limit reached'
                            : 'Select to compare'}
                      </p>
                    </div>

                    {/* Selected check */}
                    {selected && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          {limitReached && (
            <p className="mt-3 text-xs font-medium text-amber-700">
              You have selected the maximum of 5 countries.
              Remove a country to select another.
            </p>
          )}
        </section>

        {/* Comparison table */}
        <section className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

          {/* Comparison heading */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Country comparison
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Comparing {selectedCountries.length} countries
              </p>
            </div>

            {hasSelectedCountries && (
              <button
                type="button"
                onClick={clearSelection}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 sm:text-sm"
              >
                <X size={15} />
                Clear selection
              </button>
            )}
          </div>

          {/* Empty comparison */}
          {!hasSelectedCountries && (
            <div className="flex min-h-44 flex-col items-center justify-center px-4 py-10 text-center">
              <Globe size={32} className="mb-3 text-slate-400" />

              <h3 className="text-sm font-semibold text-slate-700">
                No countries selected
              </h3>

              <p className="mt-1 text-xs text-slate-500">
                Select countries above to start comparing.
              </p>
            </div>
          )}

          {/* Comparison table */}
          {hasSelectedCountries && (
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[650px] border-collapse text-left text-sm">

                {/* Country headers */}
                <thead>
                  <tr className="bg-emerald-50">
                    <th className="sticky left-0 z-10 min-w-[155px] bg-emerald-50 px-4 py-5 text-xs font-bold text-slate-700 sm:min-w-[210px] sm:px-6">
                      Comparison
                    </th>

                    {selectedCountries.map((country) => {
                      const image = getCountryImage(country)

                      return (
                        <th
                          key={country.id}
                          className="min-w-[155px] px-3 py-4 text-center sm:min-w-[190px] sm:px-5"
                        >
                          <div className="flex flex-col items-center">
                            {image ? (
                              <img
                                src={image}
                                alt={country.name}
                                className="mb-2 h-10 w-14 rounded-md object-cover"
                              />
                            ) : (
                              <span className="mb-2 text-2xl">
                                {country.flag || '🌍'}
                              </span>
                            )}

                            <span className="text-sm font-bold text-slate-900">
                              {country.name}
                            </span>

                            <span className="mt-0.5 text-xs font-normal text-slate-500">
                              {country.code}
                            </span>
                          </div>
                        </th>
                      )
                    })}
                  </tr>
                </thead>

                <tbody>
                  {comparisonSections.map((section) => (
                    <>
                      {/* Section heading */}
                      <tr key={section.title}>
                        <td
                          colSpan={selectedCountries.length + 1}
                          className="bg-slate-50 px-4 py-3 text-xs font-bold uppercase tracking-wide text-emerald-800 sm:px-6"
                        >
                          {section.title}
                        </td>
                      </tr>

                      {/* Section rows */}
                      {section.rows.map((row) => (
                        <tr
                          key={`${section.title}-${row.label}`}
                          className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                        >
                          <th className="sticky left-0 bg-white px-4 py-4 text-xs font-semibold text-slate-700 sm:px-6 sm:text-sm">
                            {row.label}
                          </th>

                          {selectedCountries.map((country) => (
                            <td
                              key={country.id}
                              className="px-3 py-4 text-center text-xs leading-5 text-slate-600 sm:px-5 sm:text-sm"
                            >
                              {displayValue(row.getValue(country))}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Footer note */}
        <p className="mt-4 text-center text-xs text-slate-500">
          Country information is managed by the FuturePath administration team.
        </p>
      </div>
    </div>
  )
}
