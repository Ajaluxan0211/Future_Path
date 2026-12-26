
import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'

import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import ScrollToTop from '../components/ScrollToTop'

import RouteLoading from '../components/RouteLoading'

const Home = lazy(() => import('../pages/Home/Home'))
const Countries = lazy(() => import('../pages/Countries/Countries'))
const Visas = lazy(() => import('../pages/Visas/Visas'))
const VisaDetail = lazy(() => import('../pages/Visas/VisaDetail'))
const Courses = lazy(() => import('../pages/Courses/Courses'))
const CourseDetail = lazy(() => import('../pages/Courses/CourseDetail'))
const CourseApply = lazy(() => import('../pages/Courses/CourseApply'))
const Universities = lazy(() => import('../pages/Universities/Universities'))
const UniversityDetail = lazy(() =>
  import('../pages/Universities/Universities').then((module) => ({
    default: module.UniversityDetail,
  }))
)
const EligibilityChecker = lazy(() => import('../pages/EligibilityChecker/EligibilityChecker'))
const Scholarships = lazy(() => import('../pages/Scholarships/Scholarships'))
const CountryComparison = lazy(() => import('../pages/CountryComparison/CountryComparison'))
const Agencies = lazy(() => import('../pages/Agencies/Agencies'))
const AgencyProfile = lazy(() => import('../pages/AgencyProfile/AgencyProfile'))
const AgencyContact = lazy(() => import('../pages/AgencyContact/AgencyContact'))
const ScholarshipDetail = lazy(() => import('../pages/ScholarshipDetail/ScholarshipDetail'))
const ScholarshipApply = lazy(() => import('../pages/ScholarshipApply/ScholarshipApply'))
const ReportScam = lazy(() => import('../pages/ReportScam/ReportScam'))
const Storie = lazy(() => import('../pages/Storie/Storie'))

const Login = lazy(() => import('../pages/Auth/Login'))
const ForgotPassword = lazy(() => import('../pages/Auth/ForgotPassword'))
const ResetPassword = lazy(() => import('../pages/Auth/ResetPassword'))
const SignUp = lazy(() => import('../pages/Auth/SignUp'))
const StudentRegister = lazy(() => import('../pages/Auth/StudentRegister'))
const AgencyRegister = lazy(() => import('../pages/Auth/AgencyRegister'))
const AdminLogin = lazy(() => import('../pages/Auth/AdminLogin'))
const AgencyApplicationStatus = lazy(() => import('../pages/Agencies/AgencyApplicationStatus'))
const NotFound = lazy(() => import('../pages/NotFound'))

const AdminRoutes = lazy(() => import('./AdminRoutes'))
const RequireStudent = lazy(() => import('./RequireStudent'))
const RequireAgency = lazy(() => import('./RequireAgency'))
const AgencyProfileSettings = lazy(() => import('../pages/AgencyProfileSettings/AgencyProfileSettings'))
const AgencyEnquiries = lazy(() => import('../pages/AgencyEnquiries/AgencyEnquiries'))
const StudentProfile = lazy(() => import('../pages/StudentProfile/StudentProfile'))
const StudentEnquiries = lazy(() => import('../pages/StudentEnquiries/StudentEnquiries'))

const FOOTER_ROUTES = [
  '/',
  '/countries',
  '/visas',
  '/report',
  '/report-scam',
  '/stories',
  '/student/profile',
  '/student/enquiries',
  '/agency/application-status',
  '/agency/profile',
  '/agency/enquiries',
]

function AccountPage({ children }) {
  return (
    <div className="min-h-[55vh] bg-[#F0F7F4] px-4 py-6 sm:px-6 sm:py-8">
      <div className="mx-auto w-full max-w-7xl">{children}</div>
    </div>
  )
}

export default function AppRoutes() {
  const { pathname } = useLocation()

  const isAdminRoute = pathname.startsWith('/admin')
  const showFooter = FOOTER_ROUTES.includes(pathname) || pathname.startsWith('/visas/')

  return (
    <div className="min-h-screen w-full">
      <ScrollToTop />

      {!isAdminRoute && <Navbar />}

      <Suspense fallback={<RouteLoading />}>
        <Routes>
        {/* Home and public pages */}
        <Route path="/" element={<Home />} />
        <Route path="/countries" element={<Countries />} />
        <Route path="/visas" element={<Visas />} />
        <Route path="/visas/:id" element={<VisaDetail />} />

        {/* Courses */}
        <Route path="/courses" element={<Courses />} />
        <Route path="/courses/:id" element={<CourseDetail />} />
        <Route path="/courses/:id/apply" element={<CourseApply />} />

        {/* Universities */}
        <Route path="/universities" element={<Universities />} />
        <Route path="/universities/:id" element={<UniversityDetail />} />

        {/* Eligibility */}
        <Route path="/eligibility" element={<EligibilityChecker />} />

        {/* Scholarships */}
        <Route path="/scholarships" element={<Scholarships />} />
        <Route
          path="/scholarships/:id/apply"
          element={<ScholarshipApply />}
        />
        <Route
          path="/scholarships/:id"
          element={<ScholarshipDetail />}
        />

        {/* Agency directory, profile, and contact */}
        <Route path="/agencies" element={<Agencies />} />
        <Route path="/agencies/:id" element={<AgencyProfile />} />
        <Route
          path="/agencies/:id/contact"
          element={<AgencyContact />}
        />

        {/* Scam reports */}
        <Route path="/report" element={<ReportScam />} />
        <Route path="/report-scam" element={<ReportScam />} />

        {/* Stories */}
        <Route path="/stories" element={<Storie />} />
        <Route path="/storie" element={<Storie />} />

        {/* Country comparison */}
        <Route path="/compare" element={<CountryComparison />} />
        <Route
          path="/countrycomparison"
          element={<CountryComparison />}
        />

        {/* Authentication */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/register" element={<SignUp />} />
        <Route
          path="/register/student"
          element={<StudentRegister />}
        />
        <Route
          path="/register/agency"
          element={<AgencyRegister />}
        />
        {/* Administrator authentication is standalone and separate from public sign-in. */}
        <Route path="/admin/login" element={<AdminLogin />} />

        {/* Legacy dashboard URLs go home; account pages use the public site chrome. */}
        <Route path="/student" element={<Navigate to="/" replace />} />
        <Route path="/student/dashboard" element={<Navigate to="/" replace />} />
        <Route path="/agency" element={<Navigate to="/" replace />} />
        <Route path="/agency/dashboard" element={<Navigate to="/" replace />} />

        <Route path="/student/profile" element={<RequireStudent><AccountPage><StudentProfile /></AccountPage></RequireStudent>} />
        <Route path="/student/enquiries" element={<RequireStudent><AccountPage><StudentEnquiries /></AccountPage></RequireStudent>} />

        <Route path="/agency/application-status" element={<RequireAgency><AccountPage><AgencyApplicationStatus /></AccountPage></RequireAgency>} />
        <Route path="/agency/profile" element={<RequireAgency><AccountPage><AgencyProfileSettings /></AccountPage></RequireAgency>} />
        <Route path="/agency/enquiries" element={<RequireAgency><AccountPage><AgencyEnquiries /></AccountPage></RequireAgency>} />

        {/* Admin dashboard */}
        <Route path="/admin/*" element={<AdminRoutes />} />

        {/* Unknown public routes */}
        <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>

      {!isAdminRoute && showFooter && <Footer />}
    </div>
  )
}
