import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Activate from './pages/Activate'
import ForgotPassword from './pages/ForgotPassword'
import StudentDashboard from './pages/StudentDashboard'
import StudentPortal from './pages/StudentPortal'
import DashboardHome from './pages/student/DashboardHome'
import LaptopsView from './pages/student/LaptopsView'
import RegisterLaptopView from './pages/student/RegisterLaptopView'
import ClearanceView from './pages/student/ClearanceView'
import SecurityView from './pages/student/SecurityView'
import NotificationsView from './pages/student/NotificationsView'
import ProfileView from './pages/student/ProfileView'
import SettingsView from './pages/student/SettingsView'
import GuardScanner from './pages/GuardScanner'
import GuardDashboard from './pages/GuardDashboard'
import AdminDashboard from './pages/AdminDashboard'
import ClearanceStatusDashboard from './pages/ClearanceStatusDashboard'
import AdminClearanceDashboard from './pages/AdminClearanceDashboard'
import OfficerClearanceQueue from './pages/OfficerClearanceQueue'

const PrivateRoute = ({ children, roles }) => {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" />
  if (roles && !roles.includes(user.role)) return <Navigate to="/login" />
  return children
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/activate" element={<Activate />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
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
        <Route path="/guard" element={
          <PrivateRoute roles={['GUARD']}>
            <GuardDashboard />
          </PrivateRoute>
        } />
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
        <Route path="/officer" element={
          <PrivateRoute roles={['LIBRARY_OFFICER','FINANCE_OFFICER','DORM_OFFICER','REGISTRAR_OFFICER','DEPARTMENT_OFFICER','LAPTOP_SECURITY_OFFICER']}>
            <OfficerClearanceQueue />
          </PrivateRoute>
        }>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<OfficerClearanceQueue />} />
          <Route path="queue" element={<OfficerClearanceQueue />} />
          <Route path="holds" element={<OfficerClearanceQueue />} />
          <Route path="resolved" element={<OfficerClearanceQueue />} />
          <Route path="search" element={<OfficerClearanceQueue />} />
          <Route path="reports" element={<OfficerClearanceQueue />} />
          <Route path="notifications" element={<OfficerClearanceQueue />} />
          <Route path="settings" element={<OfficerClearanceQueue />} />
          <Route path="profile" element={<OfficerClearanceQueue />} />
        </Route>
        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    </BrowserRouter>
  )
}