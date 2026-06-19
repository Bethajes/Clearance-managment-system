import { useRef, useEffect, useState } from 'react'
import { Bell, ChevronDown, Globe2, LogOut, Menu, Search, Settings, User, Wifi } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SEARCH_TYPES } from './constants'

export default function GuardTopNav({
  query,
  setQuery,
  searchType,
  setSearchType,
  searching,
  onSearch,
  onToggleSidebar,
  notificationsCount,
  onOpenNotifications,
  isConnected,
  user,
  onLogout,
  onNavigate,
}) {
  const { i18n } = useTranslation()
  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useRef(null)
  const currentLang = i18n.language?.startsWith('am') ? 'am' : 'en'

  useEffect(() => {
    const handleClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const toggleLang = () => {
    i18n.changeLanguage(currentLang === 'en' ? 'am' : 'en')
  }

  return (
    <header className="sticky top-0 z-20 h-[76px] flex items-center gap-4 px-4 lg:px-6 border-b border-slate-200 bg-[#F8FAFC]/90 backdrop-blur-xl">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="w-10 h-10 rounded-lg border border-slate-200 bg-white grid place-items-center shrink-0"
          aria-label="Toggle sidebar"
        >
          <Menu size={20} />
        </button>
        <div className="min-w-0">
          <h1 className="text-lg lg:text-xl font-extrabold tracking-tight text-slate-900 truncate">
            Security Verification Center
          </h1>
          <span className="text-xs text-slate-500 font-semibold hidden sm:block">
            Airport-style campus gate operations
          </span>
        </div>
      </div>

      <form
        onSubmit={onSearch}
        className="hidden md:grid flex-1 max-w-[620px] grid-cols-[auto_1fr_auto_auto_auto] items-center gap-3 px-2 py-1.5 rounded-xl border border-slate-200 bg-white/80 shadow-sm"
      >
        <Search size={18} className="text-slate-400 ml-1" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Student ID, QR Code, Serial Number, Guest Name..."
          className="min-w-0 border-0 outline-none bg-transparent text-sm font-medium text-slate-800"
        />
        <div className="w-px h-6 bg-slate-200" />
        <select
          value={searchType}
          onChange={(e) => setSearchType(e.target.value)}
          className="border-0 bg-transparent text-xs font-bold text-slate-700 outline-none cursor-pointer"
          aria-label="Search type"
        >
          {SEARCH_TYPES.map(({ id, label }) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={searching}
          className="px-4 py-2 rounded-lg bg-[#0B2A8A] text-white text-xs font-extrabold tracking-wide disabled:opacity-50"
        >
          {searching ? '...' : 'SEARCH'}
        </button>
      </form>

      <div className="flex items-center gap-2 ml-auto shrink-0">
        <button
          type="button"
          onClick={onOpenNotifications}
          className="relative w-10 h-10 rounded-lg border border-slate-200 bg-white grid place-items-center"
          aria-label="Open notifications"
        >
          <Bell size={18} />
          {notificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold grid place-items-center">
              {notificationsCount > 9 ? '9+' : notificationsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={toggleLang}
          className="w-10 h-10 rounded-lg border border-slate-200 bg-white grid place-items-center"
          aria-label="Language switcher"
          title={currentLang === 'en' ? 'Switch to Amharic' : 'Switch to English'}
        >
          <Globe2 size={18} />
        </button>

        <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 text-xs font-extrabold">
          <Wifi size={14} />
          {isConnected ? 'Live' : 'Offline'}
        </span>

        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-extrabold"
          >
            <User size={16} />
            <span className="hidden lg:inline max-w-[100px] truncate">{user?.name || 'Guard'}</span>
            <ChevronDown size={14} />
          </button>
          {profileOpen && (
            <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-xl border border-slate-100 py-2 z-50">
              <div className="px-4 py-2 border-b border-slate-50">
                <p className="text-xs font-bold text-slate-800">{user?.name}</p>
                <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => { setProfileOpen(false); onNavigate?.('settings') }}
                className="flex items-center gap-2 w-full px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                <Settings size={14} /> Settings
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-2 w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50"
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
