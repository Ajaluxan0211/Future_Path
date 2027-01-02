import { Link } from 'react-router-dom'

const FOOTER_GROUPS = [
  {
    title: 'Explore',
    links: [
      { to: '/countries', label: 'Destinations' },
      { to: '/courses', label: 'Courses' },
      { to: '/universities', label: 'Universities' },
      { to: '/visas', label: 'Visa information' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { to: '/scholarships', label: 'Scholarships' },
      { to: '/agencies', label: 'Agencies' },
      { to: '/eligibility', label: 'Eligibility checker' },
      { to: '/compare', label: 'Country comparison' },
    ],
  },
  {
    title: 'Community',
    links: [
      { to: '/stories', label: 'Stories' },
      { to: '/report', label: 'Report a concern' },
      { to: '/login', label: 'Log in' },
      { to: '/register', label: 'Create an account' },
    ],
  },
]

export default function Footer() {
  return (
    <footer className="bg-gray-900 pb-6 pt-12 text-gray-400 sm:pt-14">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        <div className="mb-10 grid min-w-0 grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10">
          <div className="min-w-0">
            <div className="mb-3 text-xl font-bold text-white">FuturePath</div>
            <p className="mb-5 break-words text-sm leading-relaxed text-gray-400 [overflow-wrap:anywhere]">
              Browse public information about international study and travel options.
            </p>
          </div>

          {FOOTER_GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title} className="min-w-0">
              <h2 className="mb-4 text-xs font-semibold uppercase tracking-widest text-gray-300">{group.title}</h2>
              <ul className="space-y-1">
                {group.links.map(({ to, label }) => (
                  <li key={to}>
                    <Link to={to} className="flex min-h-11 max-w-full items-center whitespace-normal break-words text-sm text-gray-400 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [overflow-wrap:anywhere]">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="flex min-w-0 flex-col gap-3 border-t border-gray-800 pt-5 text-xs text-gray-400 sm:flex-row sm:items-center sm:justify-between">
          <p className="break-words [overflow-wrap:anywhere]">© {new Date().getFullYear()} FuturePath.</p>
          <p>Privacy, terms and cookie policy pages are not available yet.</p>
        </div>
      </div>
    </footer>
  )
}
