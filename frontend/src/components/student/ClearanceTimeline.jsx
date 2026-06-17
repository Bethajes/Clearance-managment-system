import { CheckCircle2, Circle, Clock } from 'lucide-react'

export default function ClearanceTimeline({ approvals }) {
  if (!approvals || approvals.length === 0) return null

  return (
    <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm overflow-x-auto">
      <h3 className="text-lg font-bold text-gray-800 mb-8">Clearance Workflow</h3>
      <div className="flex items-start justify-between min-w-[800px] relative px-4">
        {/* Connection Line */}
        <div className="absolute top-[18px] left-10 right-10 h-0.5 bg-gray-100 -z-0"></div>
        
        {approvals.map((approval, index) => {
          const isApproved = approval.status === 'APPROVED'
          const isHold = approval.status === 'HOLD'
          const isPending = approval.status === 'PENDING'
          const name = approval.departmentName || approval.department_code || ''

          return (
            <div key={approval.id} className="flex flex-col items-center gap-3 relative z-10 w-32">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all duration-500 ${
                isApproved 
                  ? 'bg-emerald-500 border-emerald-500 text-white' 
                  : isHold
                  ? 'bg-amber-500 border-amber-500 text-white'
                  : 'bg-white border-gray-200 text-gray-300'
              }`}>
                {isApproved ? <CheckCircle2 size={20} /> : isHold ? <Clock size={20} /> : <Circle size={20} />}
              </div>
              <div className="text-center">
                <p className={`text-[11px] font-black uppercase tracking-widest leading-tight ${
                  isApproved ? 'text-emerald-600' : isHold ? 'text-amber-600' : 'text-gray-400'
                }`}>
                  {name}
                </p>
                <span className="text-[10px] text-gray-400 font-medium">
                  {isApproved ? 'Completed' : isHold ? 'Action Required' : 'Awaiting'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
