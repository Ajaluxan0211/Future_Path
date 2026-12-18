import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Calendar, Clock, GraduationCap, Shield } from 'lucide-react'
import Footer from '../../components/Footer'
import {
  formatCourseTuition,
  formatDuration,
  getCourseUniversities,
  requestCourseData,
} from './courseApi'

function DetailRow({ label, value }) {
  if (!value) return null
  return (
    <div className="grid gap-1 border-b border-gray-100 py-3 last:border-0 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd className="break-words text-sm font-semibold text-gray-900">{value}</dd>
    </div>
  )
}

function LoadingCourse() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8" role="status" aria-label="Loading course details">
      <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
        <div className="h-4 w-24 rounded bg-gray-100" />
        <div className="mt-6 h-8 max-w-lg rounded bg-gray-100" />
        <div className="mt-3 h-4 max-w-sm rounded bg-gray-100" />
        <div className="mt-8 h-40 rounded-xl bg-gray-100" />
      </div>
    </main>
  )
}

export default function CourseDetail() {
  const { id } = useParams()
  const [course, setCourse] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadCourse() {
      setLoading(true)
      setError(null)
      try {
        const body = await requestCourseData(`/api/courses/${encodeURIComponent(id)}`, { signal: controller.signal })
        if (!controller.signal.aborted) setCourse(body?.course || null)
      } catch (requestError) {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setCourse(null)
          setError(requestError)
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadCourse()
    return () => controller.abort()
  }, [id, retry])

  if (loading) return <div className="min-h-screen bg-[#F0F7F4]"><LoadingCourse /><Footer /></div>

  if (error || !course) {
    const notFound = error?.status === 404 || (!error && !course)
    return (
      <div className="min-h-screen bg-[#F0F7F4]">
        <main className="mx-auto max-w-3xl px-5 py-14 sm:px-8">
          <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center sm:p-12" role={notFound ? 'status' : 'alert'}>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><GraduationCap size={24} /></div>
            <h1 className="text-xl font-bold text-gray-900">{notFound ? 'Course not found' : 'Course details could not be loaded'}</h1>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-gray-500">
              {notFound ? 'This course is not publicly available. It may have been unpublished or its country may no longer be active.' : error.message}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {!notFound && <button type="button" onClick={() => setRetry((count) => count + 1)} className="rounded-lg bg-[#0D5C3A] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90">Retry</button>}
              <Link to="/courses" className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"><ArrowLeft size={15} /> Back to courses</Link>
            </div>
          </section>
        </main>
        <Footer />
      </div>
    )
  }

  const universities = getCourseUniversities(course)
  const intake = course.intake || null

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <div className="border-b border-gray-100 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-5 py-3 text-sm text-gray-500 sm:px-8">
          <Link to="/courses" className="hover:text-gray-900">Courses</Link>
          <span aria-hidden="true">/</span>
          <span className="truncate font-semibold text-gray-800">{course.title}</span>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-5 sm:p-8">
            <div className="mb-5 flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF7F1] text-[#0D5C3A]"><GraduationCap size={22} /></div>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#0D5C3A]">Course details</p>
                <h1 className="mt-1 break-words text-2xl font-bold leading-tight text-gray-900 sm:text-3xl">{course.title}</h1>
                <p className="mt-2 text-sm text-gray-500">{course.country?.name || 'Country information not listed'}</p>
              </div>
            </div>

            <div className="mb-7 flex flex-wrap gap-2">
              <span className="rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A]">{course.category || 'Category not listed'}</span>
              <span className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-600">{course.subject || 'Subject not listed'}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs text-gray-600"><Clock size={13} />{formatDuration(course)}</span>
              {course.englishRequirement && <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs text-gray-600"><Shield size={13} />{course.englishRequirement}</span>}
              {intake && <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs text-gray-600"><Calendar size={13} />{intake}</span>}
            </div>

            <section className="border-t border-gray-100 pt-5">
              <h2 className="mb-2 text-base font-bold text-gray-900">Course information</h2>
              <dl>
                <DetailRow label="Country" value={course.country?.name || 'Not listed'} />
                <DetailRow label="Category" value={course.category || 'Not listed'} />
                <DetailRow label="Degree level" value="Not provided as a separate course field" />
                <DetailRow label="Subject" value={course.subject || 'Not listed'} />
                <DetailRow label="Tuition" value={formatCourseTuition(course)} />
                <DetailRow label="Duration" value={formatDuration(course)} />
                <DetailRow label="English requirement" value={course.englishRequirement || 'Not provided'} />
                {intake && <DetailRow label="Available intake" value={intake} />}
              </dl>
            </section>

            <section className="mt-6 border-t border-gray-100 pt-5">
              <h2 className="mb-2 text-base font-bold text-gray-900">Entry requirements</h2>
              {course.entryRequirements ? (
                <p className="whitespace-pre-line break-words text-sm leading-6 text-gray-600">{course.entryRequirements}</p>
              ) : (
                <p className="text-sm text-gray-500">Entry requirements were not provided in this course record.</p>
              )}
            </section>

            <section className="mt-6 border-t border-gray-100 pt-5">
              <h2 className="mb-3 text-base font-bold text-gray-900">Associated universities</h2>
              {universities.length ? (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {universities.map((university) => (
                    <li key={university.id}>
                      <Link
                        to={`/universities/${encodeURIComponent(university.id)}`}
                        className="block rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-semibold text-gray-800 transition-colors hover:border-green-700 hover:bg-[#F6FBF8]"
                      >
                        {university.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-gray-500">University associations were not provided for this course.</p>
              )}
            </section>

            <div className="mt-7 flex flex-wrap gap-3 border-t border-gray-100 pt-5">
              <Link to={`/courses/${encodeURIComponent(course.id)}/apply`} className="inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-5 py-3 text-sm font-bold text-white hover:opacity-90">
                Apply now <ArrowRight size={16} />
              </Link>
              <Link to="/courses" className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                <ArrowLeft size={15} /> Back to courses
              </Link>
            </div>
          </section>

          <aside className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
            <h2 className="mb-4 text-base font-bold text-gray-900">Course summary</h2>
            <dl>
              <DetailRow label="Tuition" value={formatCourseTuition(course)} />
              <DetailRow label="Duration" value={formatDuration(course)} />
              <DetailRow label="Country" value={course.country?.name || 'Not listed'} />
              {intake && <DetailRow label="Intake" value={intake} />}
            </dl>
            <p className="mt-4 text-xs leading-5 text-gray-400">Course details are shown as provided by the catalog record.</p>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  )
}
