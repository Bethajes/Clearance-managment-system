import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Login from './pages/Login'
import LoginSignIn from './pages/LoginSignIn'
import Activate from './pages/Activate'
import ForgotPassword from './pages/ForgotPassword'
import StudentPortal from './pages/StudentPortal'
import DashboardHome from './pages/student/DashboardHome'
import LaptopsView from './pages/student/LaptopsView'
import RegisterLaptopView from './pages/student/RegisterLaptopView'
import ClearanceView from './pages/student/ClearanceView'
import SecurityView from './pages/student/SecurityView'
import NotificationsView from './pages/student/NotificationsView'
import ProfileView from './pages/student/ProfileView'
import SettingsView from './pages/student/SettingsView'
import GuardDashboard from './pages/GuardDashboard'
import AdminDashboard from './pages/AdminDashboard'
import AdminClearanceDashboard from './pages/AdminClearanceDashboard'
import OfficerClearanceQueue from './pages/OfficerClearanceQueue'
import OfficerActiveHolds from './pages/OfficerActiveHolds'
import OfficerResolvedCases from './pages/OfficerResolvedCases'
import OfficerSearchStudents from './pages/OfficerSearchStudents'
import OfficerReports from './pages/OfficerReports'
import OfficerNotifications from './pages/OfficerNotifications'
import OfficerSettings from './pages/OfficerSettings'
import OfficerProfile from './pages/OfficerProfile'
import OfficerLayout from './components/officer/OfficerLayout'

const OFFICER_ROLES = [
  'LIBRARY_OFFICER',
  'FINANCE_OFFICER',
  'DORM_OFFICER',
  'REGISTRAR_OFFICER',
  'DEPARTMENT_OFFICER',
  'LAPTOP_SECURITY_OFFICER',
  'ADMIN',
]

const PrivateRoute = ({ children, roles }) => {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to="/login" replace />
  return children
}

// Layout wrapper that renders PrivateRoute for nested officer routes
function OfficerLayoutWrapper() {
  return (
    <PrivateRoute roles={OFFICER_ROLES}>
      <Outlet />
    </PrivateRoute>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public */}
        <Route path="/login" element={<Login />} />
        <Route path="/login/signin" element={<LoginSignIn />} />
        <Route path="/activate" element={<Activate />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Student */}
        <Route path="/student" element={
          <PrivateRoute roles={['STUDENT']}>
            <StudentPortal />
          </PrivateRoute>
        }>
          <Route index element={<DashboardHome />} />
          <Route path="laptops" element={<LaptopsView />} />
          <Route path="clearance" element={<ClearanceView />} />
          <Route path="register" element={<RegisterLaptopView />} />
          <Route path="security" element={<SecurityView />} />
          <Route path="notifications" element={<NotificationsView />} />
          <Route path="profile" element={<ProfileView />} />
          <Route path="settings" element={<SettingsView />} />
        </Route>

        {/* Guard */}
        <Route path="/guard" element={
          <PrivateRoute roles={['GUARD']}>
            <GuardDashboard />
          </PrivateRoute>
        } />

        {/* Admin */}
        <Route path="/admin" element={
          <PrivateRoute roles={['ADMIN']}>
            <AdminDashboard />
          </PrivateRoute>
        } />
        <Route path="/admin/clearance" element={
          <PrivateRoute roles={['ADMIN']}>
            <AdminClearanceDashboard />
          </PrivateRoute>
        } />

        {/* Officer — nested routes share OfficerLayout via Outlet */}
        <Route path="/officer" element={<OfficerLayoutWrapper />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<OfficerClearanceQueue />} />
          <Route path="queue" element={<OfficerClearanceQueue />} />
          <Route path="holds" element={<OfficerActiveHolds />} />
          <Route path="resolved" element={<OfficerResolvedCases />} />
          <Route path="search" element={<OfficerSearchStudents />} />
          <Route path="reports" element={<OfficerReports />} />
          <Route path="notifications" element={<OfficerNotifications />} />
          <Route path="settings" element={<OfficerSettings />} />
          <Route path="profile" element={<OfficerProfile />} />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
