import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  ChevronRight,
  FileText,
  GraduationCap,
  ShieldCheck,
  Users,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const AGENCY_STATUS_COLORS = {
  PENDING: '#F59E0B',
  APPROVED: '#16A34A',
  REJECTED: '#EF4444',
}

const STATUS_LABELS = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  NEW: 'New',
  INVESTIGATING: 'Investigating',
  RESOLVED: 'Resolved',
}

function Panel({ title, children, action }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function StatusBadge({ status }) {
  const styles = {
    PENDING: 'bg-amber-50 text-amber-700',
    APPROVED: 'bg-emerald-100 text-emerald-800',
    REJECTED: 'bg-red-50 text-red-700',
    NEW: 'bg-red-50 text-red-700',
    INVESTIGATING: 'bg-orange-50 text-orange-700',
    RESOLVED: 'bg-emerald-50 text-emerald-700',
  }

  return (
    <span className={`inline-flex whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-medium ${styles[status] || 'bg-slate-100 text-slate-600'}`}>
      {STATUS_LABELS[status] || status}
    </span>
  )
}

function TableLink({ to, children }) {
  return (
    <Link to={to} className="text-xs font-semibold text-[#08764A] hover:underline">
      {children}
    </Link>
  )
}

function LoadingDashboard() {
  return (
    <div className="space-y-4" aria-label="Loading dashboard" aria-busy="true">
      <div className="h-14 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {Array.from({ length: 6 }, (_value, index) => (
          <div key={index} className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[1.25fr_1.1fr_0.8fr]">
        {Array.from({ length: 3 }, (_value, index) => (
          <div key={index} className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-3">
        {Array.from({ length: 3 }, (_value, index) => (
          <div key={index} className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
    </div>
  )
}

function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!value) return 'â€”'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'â€”' : date.toLocaleDateString('en-US', options)
}

function EmptyPanelMessage({ children }) {
  return (
    <p className="flex h-52 items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 text-center text-sm text-slate-500">
      {children}
    </p>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const [period, setPeriod] = useState('30')
  const [retryCount, setRetryCount] = useState(0)
  const [dashboard, setDashboard] = useState(null)
  const [loadState, setLoadState] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()

    async function loadDashboard() {
      setDashboard(null)
      setLoadState('loading')

      try {
        const response = await fetch(
          `${API_BASE_URL}/api/admin/dashboard/summary?period=${period}`,
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          },
        )
        const body = await response.json().catch(() => null)
        if (
          !response.ok ||
          body?.success !== true ||
          !body.metrics ||
          !Array.isArray(body.registrations) ||
          !Array.isArray(body.agencyApplicationsByStatus)
        ) {
          throw new Error('Dashboard request failed.')
        }

        setDashboard(body)
        setLoadState('success')
      } catch (error) {
        if (error.name === 'AbortError') return
        setLoadState('error')
      }
    }

    void loadDashboard()
    return () => controller.abort()
  }, [period, retryCount])

  const registrationChartData = useMemo(
    () => (dashboard?.registrations || []).map((item) => ({
      ...item,
      label: formatDate(`${item.date}T00:00:00`, { month: 'short', day: 'numeric' }),
    })),
    [dashboard],
  )

  const agencyChartData = useMemo(
    () => (dashboard?.agencyApplicationsByStatus || []).map((item) => ({
      ...item,
      label: STATUS_LABELS[item.status] || item.status,
    })),
    [dashboard],
  )

  if (loadState === 'loading') return <LoadingDashboard />

  if (loadState === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <AlertTriangle className="mx-auto text-red-600" size={28} />
        <h1 className="mt-3 text-lg font-bold text-slate-900">Dashboard data is unavailable</h1>
        <p className="mt-1 text-sm text-slate-600">We couldnâ€™t load the dashboard right now. Please try again.</p>
        <button
          type="button"
          onClick={() => setRetryCount((count) => count + 1)}
          className="mt-4 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
        >
          Retry
        </button>
      </div>
    )
  }

  const metrics = dashboard.metrics
  const recentApplications = dashboard.recentAgencyApplications || []
  const recentReports = dashboard.recentScamReports || []
  const registrationsHaveData = registrationChartData.some((item) => item.count > 0)
  const applicationsHaveData = agencyChartData.some((item) => item.count > 0)

  const stats = [
    { title: 'Total Accounts', value: metrics.totalAccounts, note: 'All registered account roles', icon: Users, color: 'green' },
    { title: 'Verified Agencies', value: metrics.verifiedAgencies, note: 'Approved agencies', icon: Building2, color: 'teal' },
    { title: 'Pending Applications', value: metrics.pendingAgencyApplications, note: 'Awaiting review', icon: Building2, color: 'orange' },
    { title: 'Open Scam Reports', value: metrics.openScamReports, note: 'New or investigating', icon: ShieldCheck, color: 'red' },
    { title: 'Listed Universities', value: metrics.publishedUniversities, note: 'Published in active countries', icon: GraduationCap, color: 'blue' },
    { title: 'Active Scholarships', value: metrics.publicScholarships, note: 'Visible under public rules', icon: FileText, color: 'purple' },
  ]

  const colorClasses = {
    green: 'bg-emerald-50 text-emerald-600',
    teal: 'bg-teal-50 text-teal-600',
    orange: 'bg-orange-50 text-orange-600',
    red: 'bg-red-50 text-red-600',
    blue: 'bg-blue-50 text-blue-600',
    purple: 'bg-purple-50 text-purple-600',
  }

  const quickActions = [
    { label: 'Verify Agencies', to: '/admin/agency-verification', icon: Building2, style: 'bg-emerald-50 text-emerald-800' },
    { label: 'Review Reports', to: '/admin/scam-reports', icon: ShieldCheck, style: 'bg-red-50 text-red-700' },
    { label: 'Add University', to: '/admin/universities', icon: GraduationCap, style: 'bg-blue-50 text-blue-700' },
    { label: 'Add Scholarship', to: '/admin/scholarships', icon: FileText, style: 'bg-purple-50 text-purple-700' },
  ]

  const alerts = [
    { title: 'Agency applications pending review', count: metrics.pendingAgencyApplications, icon: Building2, color: 'text-orange-600 bg-orange-50', to: '/admin/agency-verification' },
    { title: 'Scam reports to investigate', count: metrics.openScamReports, icon: ShieldCheck, color: 'text-red-600 bg-red-50', to: '/admin/scam-reports' },
    { title: 'Scholarships closing within 30 days', count: metrics.scholarshipsClosingWithin30Days, icon: AlertTriangle, color: 'text-purple-600 bg-purple-50', to: '/admin/scholarships' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="break-words text-xl font-bold tracking-tight text-slate-900 md:text-2xl">Welcome back, {user?.name?.trim() || 'Administrator'}!</h1>
          <p className="mt-1 text-sm text-slate-500">Hereâ€™s whatâ€™s happening on your platform today.</p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <p>{formatDate(dashboard.generatedAt, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
          <p className="mt-1">Updated {formatDate(dashboard.generatedAt, { hour: 'numeric', minute: '2-digit' })}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {stats.map((item) => {
          const Icon = item.icon
          return (
            <div key={item.title} className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className={`inline-flex rounded-lg p-2.5 ${colorClasses[item.color]}`}><Icon size={22} /></div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{Number(item.value || 0).toLocaleString()}</p>
              <p className="mt-1 text-xs text-slate-500">{item.title}</p>
              <p className="mt-2 text-[10px] text-slate-400">{item.note}</p>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[1.25fr_1.1fr_0.8fr]">
        <Panel
          title="Account Registrations"
          action={(
            <select
              aria-label="Registration chart period"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
            >
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
            </select>
          )}
        >
          <div className="h-52">
            {registrationsHaveData ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={registrationChartData}>
                  <defs>
                    <linearGradient id="registrationFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#16A34A" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#16A34A" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#E8EEF0" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} minTickGap={12} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} width={25} />
                  <Tooltip />
                  <Area type="monotone" dataKey="count" name="Registrations" stroke="#07804A" strokeWidth={2.5} fill="url(#registrationFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <EmptyPanelMessage>No account registrations in this period.</EmptyPanelMessage>}
          </div>
        </Panel>

        <Panel title="Agency Applications" action={<span className="text-[10px] text-slate-400">By status</span>}>
          <div className="h-52">
            {applicationsHaveData ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={agencyChartData}>
                  <CartesianGrid stroke="#E8EEF0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} width={25} />
                  <Tooltip />
                  <Bar dataKey="count" name="Applications" radius={[3, 3, 0, 0]}>
                    {agencyChartData.map((item) => <Cell key={item.status} fill={AGENCY_STATUS_COLORS[item.status] || '#64748B'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyPanelMessage>No agency applications have been submitted.</EmptyPanelMessage>}
          </div>
        </Panel>

        <Panel title="Quick Actions">
          <div className="grid grid-cols-2 gap-2">
            {quickActions.map(({ label, to, icon: Icon, style }) => (
              <Link key={label} to={to} className={`flex min-h-14 items-center gap-2 rounded-lg p-3 text-xs font-semibold transition hover:brightness-95 ${style}`}>
                <Icon size={19} className="shrink-0" />
                {label}
              </Link>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[1.15fr_1.05fr_0.72fr]">
        <Panel title="Recent Agency Applications" action={<TableLink to="/admin/agency-verification">View All</TableLink>}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-[11px]">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  {['Agency Name', 'Submitted', 'Status'].map((heading) => <th key={heading} className="px-2 py-2 font-semibold">{heading}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentApplications.map((application) => (
                  <tr key={application.id} className="hover:bg-slate-50">
                    <td className="px-2 py-3 text-slate-700">{application.name}</td>
                    <td className="whitespace-nowrap px-2 py-3 text-slate-500">{formatDate(application.submittedAt)}</td>
                    <td className="px-2 py-3"><StatusBadge status={application.verificationStatus} /></td>
                  </tr>
                ))}
                {recentApplications.length === 0 && <tr><td colSpan={3} className="px-4 py-10 text-center text-sm text-slate-500">No agency applications yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Recent Scam Reports" action={<TableLink to="/admin/scam-reports">View All</TableLink>}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-[11px]">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  {['Reported Entity', 'Category', 'Created', 'Status'].map((heading) => <th key={heading} className="px-2 py-2 font-semibold">{heading}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentReports.map((report) => (
                  <tr key={report.id} className="hover:bg-slate-50">
                    <td className="px-2 py-3 text-slate-700">{report.agencyName}</td>
                    <td className="px-2 py-3 text-slate-500">{report.category}</td>
                    <td className="whitespace-nowrap px-2 py-3 text-slate-500">{formatDate(report.createdAt)}</td>
                    <td className="px-2 py-3"><StatusBadge status={report.status} /></td>
                  </tr>
                ))}
                {recentReports.length === 0 && <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-500">No scam reports have been submitted.</td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Current Platform Alerts">
          <div className="divide-y divide-slate-100">
            {alerts.map(({ title, count, icon: Icon, color, to }) => (
              <Link to={to} key={title} className="flex items-center gap-2 py-3 hover:bg-slate-50">
                <span className={`rounded-lg p-2 ${color}`}><Icon size={17} /></span>
                <span className="flex-1 text-xs leading-5 text-slate-600"><strong className="mr-1 text-slate-900">{Number(count || 0).toLocaleString()}</strong>{title}</span>
                <ChevronRight size={15} className="text-slate-400" />
              </Link>
            ))}
          </div>
        </Panel>
      </div>

      <p className="pb-2 text-center text-[10px] text-slate-400">
        Live platform data Â· Updated {formatDate(dashboard.generatedAt, { hour: 'numeric', minute: '2-digit' })}
      </p>
    </div>
  )
}
