import { Activity } from 'lucide-react'

export default function GuardRecentActivity({ rows, full = false }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg shadow-slate-900/5">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#0B2A8A] grid place-items-center">
          <Activity size={20} />
        </div>
        <div>
          <h2 className="font-bold text-slate-900">Recent Activity</h2>
          <p className="text-xs text-slate-500 font-semibold">
            {full ? 'Full guard activity stream' : 'Latest verification decisions'}
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-10 text-center text-slate-500 text-sm font-semibold border border-dashed border-slate-200 rounded-xl bg-slate-50">
          No activity recorded yet today.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b-2 border-slate-200">
                {['Time', 'Student', 'Action', 'Clearance Status', 'Result'].map((h) => (
                  <th key={h} className="px-5 py-4 text-left text-[11px] font-black uppercase tracking-wider text-slate-500">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-slate-100">
                  <td className="px-5 py-4 text-sm font-semibold text-slate-800">{row.time}</td>
                  <td className="px-5 py-4 text-sm font-semibold text-slate-800">{row.student}</td>
                  <td className="px-5 py-4 text-sm font-semibold text-slate-800">{row.action}</td>
                  <td className="px-5 py-4 text-sm font-semibold text-slate-800">{row.clearance}</td>
                  <td className="px-5 py-4">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-full text-xs font-extrabold ${
                        row.result.includes('Denied')
                          ? 'bg-red-100 text-red-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {row.result}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
