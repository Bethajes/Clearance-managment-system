import { Outlet } from 'react-router-dom'
import StudentLayout from '../components/student/StudentLayout'

export default function StudentPortal() {
  return (
    <StudentLayout>
      <Outlet />
    </StudentLayout>
  )
}
