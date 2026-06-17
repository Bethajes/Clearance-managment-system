export default function StatCard({ title, value, subtext, icon: Icon, color, trend }) {
  const colorMap = {
    blue: 'bg-blue-50 text-blue-600',
    gold: 'bg-amber-50 text-amber-600',
    green: 'bg-emerald-50 text-emerald-600',
    red: 'bg-rose-50 text-rose-600',
    indigo: 'bg-indigo-50 text-indigo-600',
  }

  const iconColor = colorMap[color] || colorMap.blue

  return (
    <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-all duration-300 group">
      <div className="flex items-start justify-between">
        <div className={`p-3 rounded-xl ${iconColor} transition-transform group-hover:scale-110 duration-300`}>
          <Icon size={24} />
        </div>
        {trend && (
          <span className={`text-xs font-bold px-2 py-1 rounded-full ${
            trend.startsWith('+') ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
          }`}>
            {trend}
          </span>
        )}
      </div>
      <div className="mt-4">
        <h3 className="text-gray-400 text-sm font-medium tracking-wide uppercase">{title}</h3>
        <div className="flex items-baseline gap-2 mt-1">
          <span className="text-2xl font-bold text-gray-800">{value}</span>
          <span className="text-xs text-gray-400 font-medium">{subtext}</span>
        </div>
      </div>
    </div>
  )
}
