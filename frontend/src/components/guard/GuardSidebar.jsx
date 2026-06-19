import { Shield, LogOut, User } from 'lucide-react'
import { MENU_ITEMS } from './constants'

export default function GuardSidebar({
  activeView,
  onNavigate,
  onLogout,
  sidebarOpen,
  user,
  isConnected,
}) {
  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-20 lg:hidden"
          onClick={() => onNavigate(null, { closeSidebar: true })}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed lg:sticky top-0 h-screen w-[260px] flex-shrink-0 z-30 flex flex-col gap-4 p-4 text-white transition-transform duration-300 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0 lg:-ml-[260px]'
        }`}
        style={{
          background: 'linear-gradient(180deg, #071D62 0%, #0B2A8A 58%, #061847 100%)',
          boxShadow: '12px 0 32px rgba(15, 23, 42, 0.16)',
        }}
      >
        <div className="flex items-center gap-3 min-h-12">
          <div className="w-10 h-10 rounded-xl grid place-items-center bg-white/15 border border-white/20">
            <Shield size={22} />
          </div>
          <div className="leading-tight">
            <strong className="block text-sm font-extrabold tracking-tight">AASTU Digital</strong>
            <span className="text-[11px] font-semibold uppercase tracking-wide opacity-70">Campus Services</span>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 w-fit px-3 py-2 rounded-full text-xs font-bold bg-emerald-500/20 border border-emerald-300/35">
          🛡 Gate Guard
        </div>

        <nav className="flex flex-col gap-1 overflow-y-auto flex-1">
          {MENU_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-bold text-left transition-all ${
                activeView === id
                  ? 'bg-white/16 text-white shadow-[inset_3px_0_0_#60A5FA]'
                  : 'text-blue-100 hover:bg-white/8'
              }`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-bold text-left text-blue-100 hover:bg-white/8"
          >
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </nav>

        <div className="mt-auto flex gap-2.5 p-3 rounded-lg bg-white/12 border border-white/16">
          <div className="w-9 h-9 rounded-lg grid place-items-center bg-white text-[#0B2A8A] shrink-0">
            <User size={18} />
          </div>
          <div className="flex flex-col text-xs gap-0.5">
            <strong className="font-extrabold">{user?.name || 'Gate Guard'}</strong>
            <span className="opacity-70">
              {user?.id ? `Guard ID ${String(user.id).slice(0, 8)}` : 'Guard ID —'}
            </span>
            <span className="opacity-70">Current Shift: Day Gate</span>
            <em className="not-italic flex items-center gap-2 font-semibold text-emerald-300">
              <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
              {isConnected ? 'Online' : 'Offline'}
            </em>
          </div>
        </div>
      </aside>
    </>
  )
}
