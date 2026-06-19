import { useState, useEffect, useCallback } from 'react'
import API from '../api/axios'
import { useAuth } from '../context/AuthContext'
import { useSocket } from '../context/SocketContext'
import AASTUHeader from '../components/AASTUHeader'
import AASTUFooter from '../components/AASTUFooter'

const DEPT_ICONS = {
  REGISTRAR: '🎓',
  LIBRARY: '📚',
  FINANCE: '💰',
  DORMITORY: '🏠',
  STUDENT_AFFAIRS: '🤝',
  DEPARTMENT: '🏛️',
  LAPTOP_SECURITY: '💻',
}

const SEVERITY_COLORS = {
  LOW:      'bg-blue-50 text-blue-700 border-blue-200',
  MEDIUM:   'bg-amber-50 text-amber-700 border-amber-200',
  HIGH:     'bg-orange-50 text-orange-700 border-orange-200',
  CRITICAL: 'bg-red-100 text-red-800 border-red-200',
}

const HOLD_TYPE_LABELS = {
  UNRETURNED_BOOK:      'Unreturned Book',
  UNPAID_FEE:          'Unpaid Fee',
  MISSING_DOCUMENT:    'Missing Document',
  EQUIPMENT_NOT_RETURNED: 'Equipment Not Returned',
  PROPERTY_DAMAGE:     'Property Damage',
  ACADEMIC_ISSUE:      'Academic Issue',
  OTHER:               'Other',
}

// ── Hold Card ────────────────────────────────────────────────────────────────

function HoldCard({ hold }) {
  const deptCode = hold.departmentCode || ''
  const icon = DEPT_ICONS[deptCode] || '🏢'

  return (
    <div className={`p-4 rounded-xl border ${SEVERITY_COLORS[hold.severity] || SEVERITY_COLORS.MEDIUM}`}>
      <div className="flex items-start gap-3">
        <span className="text-2xl mt-0.5 select-none">{icon}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold text-sm">{hold.departmentName}</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${SEVERITY_COLORS[hold.severity]}`}>
              {hold.severity}
            </span>
          </div>
          <p className="text-xs font-semibold mt-1 uppercase tracking-wide opacity-70">
            {HOLD_TYPE_LABELS[hold.holdType] || hold.holdType}
          </p>
          <p className="text-sm mt-1">{hold.reason}</p>
          {hold.expectedResolutionDate && (
            <p className="text-xs mt-1 opacity-60">
              Expected resolution: {new Date(hold.expectedResolutionDate).toLocaleDateString()}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main ─────────────────────────────────────────────────────────────────────

export default function ClearanceStatusDashboard() {
  const { user } = useAuth()
  const { socket } = useSocket()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const studentId = user?.studentId

  const fetchStatus = useCallback(async () => {
    if (!studentId) return
    setLoading(true)
    setError('')
    try {
      const res = await API.get(`/holds/student/${encodeURIComponent(studentId)}`)
      setData(res.data)
    } catch (err) {
      if (err.response?.status === 404) {
        setData(null)
      } else {
        setError(err.response?.data?.message || 'Failed to load clearance status.')
      }
    } finally {
      setLoading(false)
    }
  }, [studentId])

  useEffect(() => { fetchStatus() }, [fetchStatus])

  useEffect(() => {
    if (!socket) return
    const handleUpdate = (d) => {
      if (d.studentId === studentId) fetchStatus()
    }
    socket.on('clearance-update', handleUpdate)
    return () => socket.off('clearance-update', handleUpdate)
  }, [socket, studentId, fetchStatus])

  const isFullyCleared = data?.isFullyCleared ?? true
  const activeHolds = data?.activeHolds ?? []
  const allHolds = data?.holds ?? []
  const resolvedHolds = allHolds.filter(h => !h.isActive)

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <AASTUHeader subtitle="Clearance Status" />

      <main className="flex-1 max-w-2xl mx-auto w-full px-4 py-8 space-y-6">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
        )}

        {loading ? (
          <div className="text-center py-16 text-gray-400">Loading…</div>
        ) : (
          <>
            {/* ── Status Banner ── */}
            {isFullyCleared ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 flex flex-col items-center text-center">
                <div className="text-5xl mb-3">🟢</div>
                <h2 className="text-2xl font-black text-emerald-700">FULLY CLEARED</h2>
                <p className="text-emerald-600 text-sm mt-1">Student has no pending obligations.</p>
              </div>
            ) : (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-6 flex flex-col items-center text-center">
                <div className="text-5xl mb-3">🔴</div>
                <h2 className="text-2xl font-black text-red-700">CLEARANCE HOLDS DETECTED</h2>
                <p className="text-red-600 text-sm mt-1">
                  {activeHolds.length} active hold{activeHolds.length !== 1 ? 's' : ''} —
                  student has unresolved obligations and cannot receive final clearance.
                </p>
              </div>
            )}

            {/* ── Active Holds ── */}
            {activeHolds.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
                <h3 className="text-base font-bold text-gray-800 mb-4 pl-3 border-l-4 border-red-500">
                  Active Holds ({activeHolds.length})
                </h3>
                <div className="space-y-3">
                  {activeHolds.map(hold => (
                    <HoldCard key={hold.id} hold={hold} />
                  ))}
                </div>
              </div>
            )}

            {/* ── No holds state ── */}
            {isFullyCleared && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center">
                <div className="text-4xl mb-3">✅</div>
                <p className="text-gray-600 font-semibold">You have no outstanding obligations.</p>
                <p className="text-gray-400 text-sm mt-1">
                  Every office has cleared you by default. You will only appear here if an office places a hold.
                </p>
              </div>
            )}

            {/* ── Resolved Holds ── */}
            {resolvedHolds.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
                <h3 className="text-base font-bold text-gray-800 mb-4 pl-3 border-l-4 border-gray-300">
                  Resolved Holds
                </h3>
                <div className="space-y-2">
                  {resolvedHolds.map(hold => (
                    <div key={hold.id} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <span className="text-xl select-none">{DEPT_ICONS[hold.departmentCode] || '🏢'}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-gray-700">{hold.departmentName}</span>
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">Resolved</span>
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5 line-through">{hold.reason}</p>
                        {hold.resolutionNote && (
                          <p className="text-xs text-gray-400 mt-0.5 italic">"{hold.resolutionNote}"</p>
                        )}
                        <p className="text-[10px] text-gray-400 mt-1">
                          Resolved {hold.resolvedAt ? new Date(hold.resolvedAt).toLocaleDateString() : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <AASTUFooter />
    </div>
  )
}
