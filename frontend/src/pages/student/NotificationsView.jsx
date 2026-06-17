import { Bell, CheckCircle2, AlertCircle, Laptop, GraduationCap, Clock } from 'lucide-react'
import { useState } from 'react'

export default function NotificationsView() {
  const [notifications, setNotifications] = useState([
    { 
      id: 1, 
      type: 'CLEARANCE', 
      title: 'Clearance Approved', 
      message: 'The Library has approved your clearance request. You are one step closer to graduation!', 
      time: '2 hours ago', 
      unread: true,
      icon: GraduationCap,
      color: 'emerald'
    },
    { 
      id: 2, 
      type: 'LAPTOP', 
      title: 'New Laptop Registered', 
      message: 'Dell Latitude 5520 (SN-DELL-12345) was successfully registered to your account.', 
      time: '5 hours ago', 
      unread: false,
      icon: Laptop,
      color: 'blue'
    },
    { 
      id: 3, 
      type: 'SECURITY', 
      title: 'Security Alert', 
      message: 'Your laptop was scanned at Gate 2 for campus entry.', 
      time: 'Yesterday, 09:15 AM', 
      unread: false,
      icon: AlertCircle,
      color: 'amber'
    },
    { 
      id: 4, 
      type: 'SYSTEM', 
      title: 'Welcome to AASTU Gate', 
      message: 'Welcome to the new student portal! Start by registering your laptop.', 
      time: '3 days ago', 
      unread: false,
      icon: CheckCircle2,
      color: 'indigo'
    },
  ])

  const markAllRead = () => {
    setNotifications(notifications.map(n => ({ ...n, unread: false })))
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Notifications</h1>
          <p className="text-sm text-gray-500">Stay updated with your clearance status and security alerts</p>
        </div>
        <button 
          onClick={markAllRead}
          className="text-sm font-bold text-aastu-blue hover:text-blue-700 transition-colors"
        >
          Mark all as read
        </button>
      </div>

      <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
        {notifications.length > 0 ? (
          <div className="divide-y divide-gray-50">
            {notifications.map((n) => (
              <div key={n.id} className={`p-6 flex gap-6 transition-all ${n.unread ? 'bg-blue-50/30' : 'hover:bg-gray-50/50'}`}>
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
                  n.color === 'emerald' ? 'bg-emerald-100 text-emerald-600' :
                  n.color === 'blue' ? 'bg-blue-100 text-blue-600' :
                  n.color === 'amber' ? 'bg-amber-100 text-amber-600' :
                  'bg-indigo-100 text-indigo-600'
                }`}>
                  <n.icon size={24} />
                </div>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className={`font-bold ${n.unread ? 'text-gray-900' : 'text-gray-700'}`}>{n.title}</h3>
                    <span className="text-[10px] font-medium text-gray-400 flex items-center gap-1 uppercase tracking-wider">
                      <Clock size={10} /> {n.time}
                    </span>
                  </div>
                  <p className="text-sm text-gray-500 leading-relaxed">{n.message}</p>
                  {n.unread && (
                    <div className="pt-2">
                      <span className="w-2 h-2 bg-aastu-blue rounded-full inline-block"></span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-20 text-center">
            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Bell className="text-gray-200" size={32} />
            </div>
            <p className="text-gray-400 font-medium">No notifications yet</p>
          </div>
        )}
      </div>

      <div className="text-center">
        <button className="px-8 py-3 bg-gray-50 text-gray-500 rounded-xl font-bold text-sm hover:bg-gray-100 transition-all">
          Load More
        </button>
      </div>
    </div>
  )
}
