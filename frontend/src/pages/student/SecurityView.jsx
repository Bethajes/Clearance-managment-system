import { ShieldCheck, MapPin, Clock, ArrowUpRight, Activity } from 'lucide-react'
import { useState, useEffect } from 'react'
import API from '../../api/axios'

export default function SecurityView() {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchLogs = async () => {
      try {
        const res = await API.get('/laptops/my')
        // In a real app, we'd have a specific security logs endpoint
        // For now, we'll simulate some gate logs based on registered laptops
        setLogs([
          { id: 1, gate: 'Main Gate (Gate 1)', type: 'ENTRY', time: 'Today, 8:45 AM', status: 'VERIFIED', device: 'Dell Latitude 5520' },
          { id: 2, gate: 'East Gate (Gate 3)', type: 'EXIT', time: 'Yesterday, 5:30 PM', status: 'VERIFIED', device: 'Dell Latitude 5520' },
          { id: 3, gate: 'Main Gate (Gate 1)', type: 'ENTRY', time: 'May 25, 2026, 9:00 AM', status: 'VERIFIED', device: 'Dell Latitude 5520' },
        ])
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    fetchLogs()
  }, [])

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Security Status</h1>
          <p className="text-sm text-gray-500">Monitor your device movement and gate verification history</p>
        </div>
        <div className="px-4 py-2 bg-emerald-50 text-emerald-600 rounded-xl flex items-center gap-2">
          <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
          <span className="text-xs font-bold uppercase tracking-wider">All Devices Secure</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center mb-4">
            <Activity size={20} />
          </div>
          <h3 className="font-bold text-gray-800">Current Presence</h3>
          <p className="text-2xl font-black text-aastu-blue mt-1">On Campus</p>
          <p className="text-xs text-gray-400 mt-1">Verified at Gate 1</p>
        </div>
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mb-4">
            <Clock size={20} />
          </div>
          <h3 className="font-bold text-gray-800">Last Scan</h3>
          <p className="text-2xl font-black text-indigo-600 mt-1">08:45 AM</p>
          <p className="text-xs text-gray-400 mt-1">May 27, 2026</p>
        </div>
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center mb-4">
            <ShieldCheck size={20} />
          </div>
          <h3 className="font-bold text-gray-800">Security Rating</h3>
          <p className="text-2xl font-black text-emerald-600 mt-1">Excellent</p>
          <p className="text-xs text-gray-400 mt-1">100% Verification Rate</p>
        </div>
      </div>

      <section className="space-y-6">
        <h2 className="text-xl font-bold text-gray-800">Recent Gate Activity</h2>
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="divide-y divide-gray-50">
            {logs.map((log) => (
              <div key={log.id} className="p-6 flex items-center justify-between hover:bg-gray-50/50 transition-all">
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                    log.type === 'ENTRY' ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'
                  }`}>
                    {log.type === 'ENTRY' ? <ArrowUpRight size={20} className="rotate-0" /> : <ArrowUpRight size={20} className="rotate-180" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-gray-800">{log.gate}</p>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-tighter ${
                        log.type === 'ENTRY' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {log.type}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <Clock size={12} /> {log.time}
                      </p>
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <MapPin size={12} /> {log.device}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <span className="px-3 py-1 bg-gray-50 text-gray-500 rounded-lg text-[10px] font-bold uppercase tracking-widest border border-gray-100">
                    {log.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
