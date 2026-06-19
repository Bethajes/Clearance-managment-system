import { useState, useEffect } from 'react'
import Sidebar from './Sidebar'
import Navbar from './Navbar'
import API from '../../api/axios'
import { useAuth } from '../../context/AuthContext'

export default function StudentLayout({ children }) {
  const { user, updateUser } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    if (!user?.studentId) return
    let cancelled = false

    API.get(`/clearance/status/${encodeURIComponent(user.studentId)}`)
      .then((res) => {
        if (cancelled) return
        const profile = res.data?.request
        if (!profile) return
        const patch = {}
        if (profile.photo && profile.photo !== user.photo) patch.photo = profile.photo
        if (profile.department && profile.department !== user.department) patch.department = profile.department
        if (Object.keys(patch).length > 0) updateUser(patch)
      })
      .catch(() => {})

    return () => { cancelled = true }
  }, [user?.studentId, updateUser])

  return (
    <div className="min-h-screen bg-background flex">
      <Sidebar 
        collapsed={collapsed} 
        setCollapsed={setCollapsed} 
        mobileOpen={mobileOpen} 
        setMobileOpen={setMobileOpen} 
      />
      
      <div 
        className={`flex-1 transition-all duration-300 min-w-0 ${
          collapsed ? 'lg:pl-20' : 'lg:pl-64'
        }`}
      >
        <Navbar onMenuClick={() => setMobileOpen(true)} />
        <main className="p-4 md:p-8 max-w-7xl mx-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
