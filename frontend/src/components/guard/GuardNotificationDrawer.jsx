import { Bell, X } from 'lucide-react'
import { COLORS } from './constants'

export default function GuardNotificationDrawer({ notifications, onClose, onDismiss }) {
  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/25 flex justify-end"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="presentation"
    >
      <aside className="w-full max-w-[390px] h-full bg-white p-6 shadow-2xl overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <Bell size={24} color={COLORS.primary} />
            <div>
              <h2 className="text-lg font-black text-slate-900">Notifications</h2>
              <p className="text-xs text-slate-500 font-semibold">Real-time Security Feed</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-slate-100 grid place-items-center"
            aria-label="Close notifications"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          {notifications.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-sm font-semibold border border-dashed border-slate-200 rounded-xl">
              No new notifications
            </div>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-[auto_1fr_auto] gap-3 items-start p-4 rounded-xl border border-slate-200 bg-white shadow-sm"
              >
                <span
                  className={`w-3 h-3 rounded-full mt-1 ${
                    item.tone === 'danger'
                      ? 'bg-red-600'
                      : item.tone === 'success'
                        ? 'bg-emerald-600'
                        : 'bg-amber-500'
                  }`}
                />
                <div>
                  <strong className="text-sm text-slate-900 block">{item.title}</strong>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{item.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(item.id)}
                  className="text-slate-400 hover:text-slate-600"
                  aria-label="Dismiss notification"
                >
                  <X size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  )
}

export function NotificationFeed({ notifications }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg">
      <div className="flex items-center gap-3 mb-4">
        <Bell size={20} className="text-[#0B2A8A]" />
        <div>
          <h2 className="font-bold text-slate-900">Notifications</h2>
          <p className="text-xs text-slate-500 font-semibold">Live clearance and security events</p>
        </div>
      </div>
      <div className="space-y-3">
        {notifications.length === 0 ? (
          <div className="py-8 text-center text-slate-500 text-sm">No notifications</div>
        ) : (
          notifications.map((item) => (
            <div key={item.id} className="flex gap-3 p-4 rounded-xl border border-slate-200">
              <span
                className={`w-3 h-3 rounded-full shrink-0 mt-1 ${
                  item.tone === 'danger' ? 'bg-red-600' : item.tone === 'success' ? 'bg-emerald-600' : 'bg-amber-500'
                }`}
              />
              <div>
                <strong className="text-sm text-slate-900">{item.title}</strong>
                <p className="text-xs text-slate-500 mt-1">{item.body}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
