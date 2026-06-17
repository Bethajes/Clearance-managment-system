import { Bell, Laptop, GraduationCap, ShieldAlert, CheckCircle2 } from 'lucide-react'

export default function NotificationItem({ notification }) {
  const getIcon = (type) => {
    switch (type) {
      case 'CLEARANCE': return { icon: GraduationCap, color: 'text-blue-500', bg: 'bg-blue-50' }
      case 'LAPTOP': return { icon: Laptop, color: 'text-amber-500', bg: 'bg-amber-50' }
      case 'SECURITY': return { icon: ShieldAlert, color: 'text-rose-500', bg: 'bg-rose-50' }
      default: return { icon: Bell, color: 'text-gray-500', bg: 'bg-gray-50' }
    }
  }

  const config = getIcon(notification.type)
  const Icon = config.icon

  return (
    <div className="flex items-start gap-4 p-4 rounded-2xl hover:bg-gray-50 transition-colors group cursor-pointer">
      <div className={`p-3 rounded-xl ${config.bg} ${config.color} transition-transform group-hover:scale-110`}>
        <Icon size={18} />
      </div>
      <div className="flex-1">
        <div className="flex items-center justify-between mb-0.5">
          <h4 className="text-sm font-bold text-gray-800">{notification.title}</h4>
          <span className="text-[10px] font-medium text-gray-400">{notification.time}</span>
        </div>
        <p className="text-xs text-gray-500 leading-relaxed">{notification.message}</p>
      </div>
      {notification.unread && (
        <div className="w-2 h-2 bg-aastu-blue rounded-full mt-2"></div>
      )}
    </div>
  )
}
