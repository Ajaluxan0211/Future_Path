import { MessageSquareOff } from 'lucide-react'

export default function AgencyReviews() {
  return (
    <section
      aria-labelledby="agency-reviews-unavailable-title"
      className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="flex items-start gap-4">
        <div className="shrink-0 rounded-xl bg-slate-100 p-3 text-slate-600" aria-hidden="true">
          <MessageSquareOff size={22} />
        </div>
        <div className="min-w-0">
          <h2 id="agency-reviews-unavailable-title" className="text-xl font-bold">
            Agency reviews are unavailable
          </h2>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            Review listings and submissions are paused while moderation is being prepared. No ratings or review counts are displayed.
          </p>
        </div>
      </div>
    </section>
  )
}
