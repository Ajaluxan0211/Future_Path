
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
const SignUp = lazy(() => import('../pages/Auth/SignUp'))
const StudentRegister = lazy(() => import('../pages/Auth/StudentRegister'))
const AgencyRegister = lazy(() => import('../pages/Auth/AgencyRegister'))
const AdminRegister = lazy(() => import('../pages/Auth/AdminRegister'))
const AgencyApplicationStatus = lazy(() => import('../pages/Agencies/AgencyApplicationStatus'))
const NotFound = lazy(() => import('../pages/NotFound'))

const AdminRoutes = lazy(() => import('./AdminRoutes'))
const RequireStudent = lazy(() => import('./RequireStudent'))
const RequireAgency = lazy(() => import('./RequireAgency'))
const AgencyLayout = lazy(() => import('../layouts/AgencyLayout'))
const AgencyDashboard = lazy(() => import('../pages/AgencyDashboard/AgencyDashboard'))
const AgencyProfileSettings = lazy(() => import('../pages/AgencyProfileSettings/AgencyProfileSettings'))
const AgencyEnquiries = lazy(() => import('../pages/AgencyEnquiries/AgencyEnquiries'))
const StudentLayout = lazy(() => import('../layouts/StudentLayout'))
const StudentDashboard = lazy(() => import('../pages/StudentDashboard/StudentDashboard'))
const StudentProfile = lazy(() => import('../pages/StudentProfile/StudentProfile'))
const StudentEnquiries = lazy(() => import('../pages/StudentEnquiries/StudentEnquiries'))

const FOOTER_ROUTES = [
  '/',
  '/countries',
  '/visas',
  '/report',
  '/report-scam',
  '/stories',
]

export default function AppRoutes() {
  const { pathname } = useLocation()

  const isAdminRoute = pathname.startsWith('/admin')
  const isStudentRoute = pathname.startsWith('/student')
  const isAgencyRoute = pathname.startsWith('/agency')
  const showFooter = FOOTER_ROUTES.includes(pathname) || pathname.startsWith('/visas/')

  return (
    <div className="min-h-screen w-full">
      <ScrollToTop />

      {!isAdminRoute && !isStudentRoute && !isAgencyRoute && <Navbar />}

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
        <Route path="/register" element={<SignUp />} />
        <Route
          path="/register/student"
          element={<StudentRegister />}
        />
        <Route
          path="/register/agency"
          element={<AgencyRegister />}
        />
        <Route path="/admin-register" element={<AdminRegister />} />

        {/* Protected agency workspace */}
        <Route
          path="/agency"
          element={
            <RequireAgency>
              <AgencyLayout />
            </RequireAgency>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AgencyDashboard />} />
          <Route path="application-status" element={<AgencyApplicationStatus />} />
          <Route path="profile" element={<AgencyProfileSettings />} />
          <Route path="enquiries" element={<AgencyEnquiries />} />
        </Route>

        {/* Student dashboard */}
        <Route
          path="/student"
          element={
            <RequireStudent>
              <StudentLayout />
            </RequireStudent>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<StudentDashboard />} />
          <Route path="profile" element={<StudentProfile />} />
          <Route path="enquiries" element={<StudentEnquiries />} />
        </Route>

        {/* Admin dashboard */}
        <Route path="/admin/*" element={<AdminRoutes />} />

        {/* Unknown public routes */}
        <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>

      {!isAdminRoute && !isStudentRoute && !isAgencyRoute && showFooter && <Footer />}
    </div>
  )
}
