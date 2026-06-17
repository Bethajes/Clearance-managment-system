import { CheckCircle2, Clock, AlertCircle, HelpCircle, ArrowRight } from 'lucide-react'

const DEPT_ICONS = {
  REGISTRAR: '🎓', 
  LIBRARY: '📚', 
  FINANCE: '💰',
  DORMITORY: '🏠', 
  STUDENT_AFFAIRS: '🏛️', 
  LAPTOP_SECURITY: '💻',
}

export default function OfficeCard({ approval }) {
  const code = approval.departmentCode || approval.department_code || ''
  const name = approval.departmentName || approval.department_name || code
  
  const getStatusConfig = (status) => {
    switch (status) {
      case 'APPROVED': 
        return { 
          color: 'text-emerald-600', 
          bg: 'bg-emerald-50', 
          border: 'border-emerald-100',
          icon: CheckCircle2,
          label: 'Approved'
        }
      case 'HOLD': 
        return { 
          color: 'text-amber-600', 
          bg: 'bg-amber-50', 
          border: 'border-amber-100',
          icon: Clock,
          label: 'On Hold'
        }
      case 'REJECTED': 
        return { 
          color: 'text-rose-600', 
          bg: 'bg-rose-50', 
          border: 'border-rose-100',
          icon: AlertCircle,
          label: 'Rejected'
        }
      case 'SKIPPED': 
        return { 
          color: 'text-gray-400', 
          bg: 'bg-gray-50', 
          border: 'border-gray-100',
          icon: HelpCircle,
          label: 'Skipped'
        }
      default: 
        return { 
          color: 'text-gray-400', 
          bg: 'bg-gray-50', 
          border: 'border-gray-100',
          icon: Clock,
          label: 'Pending'
        }
    }
  }

  const config = getStatusConfig(approval.status)
  const StatusIcon = config.icon

  return (
    <div className={`p-5 rounded-2xl border transition-all duration-300 hover:shadow-md group ${config.bg} ${config.border}`}>
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-white flex items-center justify-center text-2xl shadow-sm group-hover:scale-110 transition-transform">
            {DEPT_ICONS[code] || '🏢'}
          </div>
          <div>
            <h4 className="font-bold text-gray-800 text-sm leading-tight">{name}</h4>
            <div className={`flex items-center gap-1.5 mt-1 ${config.color}`}>
              <StatusIcon size={14} />
              <span className="text-[11px] font-bold uppercase tracking-wider">{config.label}</span>
            </div>
          </div>
        </div>
      </div>

      {approval.comment && (
        <div className="bg-white/50 rounded-xl p-3 mb-4">
          <p className="text-xs text-gray-600 italic">"{approval.comment}"</p>
        </div>
      )}

      <div className="flex items-center justify-between mt-auto">
        <div className="flex flex-col">
          <span className="text-[10px] text-gray-400 uppercase font-bold tracking-tighter">Last Update</span>
          <span className="text-[11px] font-medium text-gray-600">
            {approval.updatedAt ? new Date(approval.updatedAt).toLocaleDateString() : 'Pending'}
          </span>
        </div>
        
        {approval.status !== 'APPROVED' && (
          <button className="flex items-center gap-1 text-[11px] font-bold text-aastu-blue hover:gap-2 transition-all">
            ACTION REQUIRED <ArrowRight size={12} />
          </button>
        )}
      </div>
    </div>
  )
}
