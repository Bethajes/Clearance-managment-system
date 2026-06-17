import { Link, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Laptop,
  PlusCircle,
  GraduationCap,
  ShieldCheck,
  Bell,
  User,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { useAuth } from '../../context/AuthContext'

export default function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const location = useLocation()
  const { logout } = useAuth()

  // Close mobile sidebar on route change
  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname, setMobileOpen])

  const menuItems = [
    { name: 'Dashboard', icon: LayoutDashboard, path: '/student' },
    { name: 'My Laptops', icon: Laptop, path: '/student/laptops' },
    { name: 'Register Laptop', icon: PlusCircle, path: '/student/register' },
    { name: 'Academic Clearance', icon: GraduationCap, path: '/student/clearance' },
    { name: 'Security Status', icon: ShieldCheck, path: '/student/security' },
    { name: 'Notifications', icon: Bell, path: '/student/notifications' },
  ]

  const bottomItems = [
    { name: 'Profile', icon: User, path: '/student/profile' },
    { name: 'Settings', icon: Settings, path: '/student/settings' },
  ]

  return (
    <>
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div 
          className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm z-50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        ></div>
      )}

      <div 
        className={`fixed left-0 top-0 h-full bg-white border-r border-gray-200 transition-all duration-300 z-50 flex flex-col 
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'} 
          ${collapsed ? 'w-20' : 'w-64'}
        `}
      >
        {/* Logo Section */}
        <div className="p-6 flex items-center justify-between border-b border-gray-50">
          {(!collapsed || mobileOpen) && (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-aastu-blue rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-lg">A</span>
              </div>
              <div className="flex flex-col">
                <span className="text-aastu-blue font-bold text-sm leading-tight">AASTU GATE</span>
                <span className="text-gray-400 text-[10px] font-medium tracking-wider">STUDENT PORTAL</span>
              </div>
            </div>
          )}
          {(collapsed && !mobileOpen) && (
            <div className="w-8 h-8 bg-aastu-blue rounded-lg flex items-center justify-center mx-auto">
              <span className="text-white font-bold text-lg">A</span>
            </div>
          )}
          
          <button 
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:block absolute -right-3 top-20 bg-white border border-gray-200 rounded-full p-1 shadow-sm hover:bg-gray-50 transition-colors"
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>

          <button 
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-gray-400 hover:text-gray-600"
          >
            <X size={20} />
          </button>
        </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto py-6 px-4 space-y-2">
        {menuItems.map((item) => {
          const isActive = location.pathname === item.path
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group ${
                isActive 
                  ? 'bg-aastu-blue text-white shadow-lg shadow-aastu-blue/20' 
                  : 'text-gray-500 hover:bg-gray-50 hover:text-aastu-blue'
              }`}
            >
                <item.icon size={20} className={isActive ? 'text-white' : 'text-gray-400 group-hover:text-aastu-blue'} />
                {(!collapsed || mobileOpen) && <span className="font-medium text-sm">{item.name}</span>}
              </Link>
          )
        })}
      </div>

      {/* Bottom Actions */}
      <div className="p-4 border-t border-gray-50 space-y-2">
        {bottomItems.map((item) => {
          const isActive = location.pathname === item.path
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group ${
                isActive 
                  ? 'bg-gray-100 text-aastu-blue' 
                  : 'text-gray-500 hover:bg-gray-50 hover:text-aastu-blue'
              }`}
            >
              <item.icon size={20} className="text-gray-400 group-hover:text-aastu-blue" />
              {(!collapsed || mobileOpen) && <span className="font-medium text-sm">{item.name}</span>}
            </Link>
          )
        })}
        <button
          onClick={logout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-red-500 hover:bg-red-50 transition-all duration-200 group"
        >
          <LogOut size={20} className="text-red-400 group-hover:text-red-500" />
          {(!collapsed || mobileOpen) && <span className="font-medium text-sm">Logout</span>}
        </button>
      </div>
    </div>
  </>
)
}
