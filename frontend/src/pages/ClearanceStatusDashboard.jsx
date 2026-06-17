import { useState, useEffect, useCallback } from 'react'
import API from '../api/axios'
import { useAuth } from '../context/AuthContext'
import { useSocket } from '../context/SocketContext'
import AASTUHeader from '../components/AASTUHeader'
import AASTUFooter from '../components/AASTUFooter'

// ── Status helpers ────────────────────────────────────────────────────────────

const DEPT_ICONS = {
  REGISTRAR: '🎓',
  LIBRARY: '📚',
  DORMITORY: '🏠',
  STUDENT_AFFAIRS: '🤝',
  DEPARTMENT: '🏛️',
  LAPTOP_SECURITY: '💻',
}

function approvalIcon(status) {
  switch (status) {
    case 'APPROVED': return (
      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-green-100 text-green-600 text-lg font-bold">✓</span>
    )
    case 'REJECTED': return (
      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-red-100 text-red-600 text-lg font-bold">✕</span>
    )
    case 'SKIPPED': return (
      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-gray-100 text-gray-500 text-lg">—</span>
    )
    default: return (
      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-yellow-100 text-yellow-600 text-lg">⏳</span>
    )
  }
}

function approvalBadge(status) {
  const base = 'inline-block px-3 py-1 rounded-full text-xs font-semibold'
  switch (status) {
    case 'APPROVED': return <span className={`${base} bg-green-100 text-green-700`}>Approved</span>
    case 'REJECTED': return <span className={`${base} bg-red-100 text-red-700`}>Rejected</span>
    case 'SKIPPED':  return <span className={`${base} bg-gray-100 text-gray-600`}>Skipped</span>
    default:         return <span className={`${base} bg-yellow-100 text-yellow-700`}>Pending</span>
  }
}

function requestStatusBadge(status) {
  const base = 'inline-block px-3 py-1 rounded-full text-sm font-semibold'
  switch (status) {
    case 'CLEARED':           return <span className={`${base} bg-green-100 text-green-700`}>✅ Cleared</span>
    case 'PARTIALLY_CLEARED': return <span className={`${base} bg-blue-100 text-blue-700`}>🔄 In Progress</span>
    case 'REJECTED':          return <span className={`${base} bg-red-100 text-red-700`}>❌ Rejected</span>
    case 'BLOCKED':           return <span className={`${base} bg-orange-100 text-orange-700`}>🚫 Blocked</span>
    default:                  return <span className={`${base} bg-yellow-100 text-yellow-700`}>⏳ Pending</span>
  }
}

// ── Progress Bar ──────────────────────────────────────────────────────────────

function ProgressBar({ value, clearedCount, totalCount }) {
  const pct = Math.min(100, Math.max(0, value ?? 0))
  const color = pct === 100 ? 'bg-green-500' : pct > 50 ? 'bg-blue-500' : 'bg-yellow-400'
  return (
    <div>
      <div className="flex justify-between items-center mb-1">
        <span className="text-sm font-medium text-gray-600">Clearance Progress</span>
        <span className="text-sm font-bold text-gray-800">{clearedCount}/{totalCount} Departments Cleared</span>
      </div>
      <div className="w-full h-3 bg-gray-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${pct}%` }}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
    </div>
  )
}

// ── Department Card ───────────────────────────────────────────────────────────

function DepartmentCard({ approval }) {
  const deptCode = approval.departmentCode || approval.department_code || ''
  const deptName = approval.departmentName || approval.department_name || deptCode
  const status   = approval.status || 'PENDING'
  const verificationStatus = approval.verificationStatus || 'PENDING'
  const autoApproved = approval.autoApproved === true
  const comment  = approval.comment

  return (
    <div className={`
      flex items-start gap-4 p-4 rounded-xl border transition-all
      ${status === 'APPROVED' ? 'border-green-200 bg-green-50' :
        status === 'REJECTED' ? 'border-red-200 bg-red-50' :
        status === 'SKIPPED'  ? 'border-gray-200 bg-gray-50' :
                                'border-yellow-200 bg-yellow-50'}
    `}>
      <div className="text-2xl mt-0.5 select-none">
        {DEPT_ICONS[deptCode] || '🏢'}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold text-gray-800 text-sm">{deptName}</span>
          <div className="flex gap-2">
            {autoApproved && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 uppercase tracking-tight">
                Auto-Verified
              </span>
            )}
            {approvalBadge(status)}
          </div>
        </div>
        
        {/* Rejection Reason */}
        {status === 'REJECTED' && comment && (
          <p className="mt-1 text-xs text-red-600 font-medium">
            Reason: {comment}
          </p>
        )}

        {/* Verification Status info */}
        {verificationStatus !== 'PENDING' && status === 'PENDING' && (
          <p className="mt-1 text-[11px] font-medium text-gray-500 uppercase tracking-wide">
            Auto-Verify: <span className={verificationStatus === 'SUCCESS' ? 'text-green-600' : 'text-orange-600'}>{verificationStatus}</span>
          </p>
        )}

        {status !== 'REJECTED' && comment && (
          <p className="mt-1 text-xs text-gray-500 italic truncate" title={comment}>
            "{comment}"
          </p>
        )}
        {approval.actedAt && (
          <p className="mt-1 text-xs text-gray-400">
            {new Date(approval.actedAt).toLocaleDateString()}
          </p>
        )}
      </div>
      <div className="flex-shrink-0">
        {approvalIcon(status)}
      </div>
    </div>
  )
}

// ── Rejection Reasons ─────────────────────────────────────────────────────────

function RejectionReasonsSection({ reasons }) {
  if (!reasons || reasons.length === 0) return null

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-red-100 p-6">
      <h3 className="text-base font-bold text-gray-800 mb-4 pl-3 border-l-4 border-red-500">
        Issues Requiring Attention
      </h3>
      <div className="space-y-3">
        {reasons.map((r, i) => (
          <div key={i} className="flex gap-3 p-3 rounded-lg bg-red-50 border border-red-100">
            <span className="text-red-500 text-lg">⚠️</span>
            <div>
              <p className="text-xs font-bold text-red-800 uppercase tracking-wide">
                {r.departmentName}
              </p>
              <p className="text-sm text-red-700 mt-0.5">{r.reason}</p>
              <p className="text-[10px] text-red-400 mt-1 uppercase">Source: {r.source?.replace(/_/g, ' ')}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── History Card ──────────────────────────────────────────────────────────────

function HistoryCard({ request }) {
  return (
    <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-200">
      <div>
        <p className="text-sm font-medium text-gray-700">
          {request.requestType || 'Clearance'} — {request.academicYear || '—'}
        </p>
        <p className="text-xs text-gray-400 mt-0.5">
          {new Date(request.requestedAt).toLocaleDateString()}
        </p>
      </div>
      {requestStatusBadge(request.status)}
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function ClearanceStatusDashboard() {
  const { user } = useAuth()
  const { socket } = useSocket()
  const [clearance, setClearance]   = useState(null)
  const [history, setHistory]       = useState([])
  const [rejectionReasons, setRejectionReasons] = useState([])
  const [loading, setLoading]       = useState(true)
  const [initiating, setInitiating] = useState(false)
  const [error, setError]           = useState('')
  const [success, setSuccess]       = useState('')

  const studentId = user?.studentId

  const fetchStatus = useCallback(async () => {
    if (!studentId) return
    setLoading(true)
    setError('')
    try {
      // Req 9: Fix student ID routing issues by using URL encoding
      const res = await API.get(`/clearance/status/${encodeURIComponent(studentId)}`)
      // The backend returns { request, departments, aggregatedRejections, history }
      setClearance(res.data.request ?? res.data)
      setHistory(res.data.history ?? [])
      setRejectionReasons(res.data.aggregatedRejections?.reasons ?? [])
    } catch (err) {
      if (err.response?.status === 404) {
        setClearance(null)
        setHistory([])
        setRejectionReasons([])
      } else {
        setError(err.response?.data?.message || 'Failed to load clearance status.')
      }
    } finally {
      setLoading(false)
    }
  }, [studentId])

  useEffect(() => { fetchStatus() }, [fetchStatus])

  // WebSocket real-time updates
  useEffect(() => {
    if (!socket) return

    const handleUpdate = (data) => {
      // Refresh if the update is for this student
      if (data.studentId === studentId) {
        fetchStatus()
      }
    }

    socket.on('verification:status-changed', handleUpdate)
    socket.on('verification:completed', handleUpdate)
    socket.on('clearance:initiated', handleUpdate)

    return () => {
      socket.off('verification:status-changed', handleUpdate)
      socket.off('verification:completed', handleUpdate)
      socket.off('clearance:initiated', handleUpdate)
    }
  }, [socket, studentId, fetchStatus])

  const handleInitiate = async () => {
    setInitiating(true)
    setError('')
    setSuccess('')
    try {
      await API.post('/clearance/initiate')
      setSuccess('Clearance request submitted successfully.')
      fetchStatus()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to initiate clearance request.')
    } finally {
      setInitiating(false)
    }
  }

  const approvals    = clearance?.approvals ?? []
  const progress     = clearance?.progressPercentage ?? 0
  const clearedCount = clearance?.clearedCount ?? 0
  const totalCount   = clearance?.totalCount ?? 0
  const isBlocked    = clearance?.blocked

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <AASTUHeader subtitle="Clearance Status" />

      <main className="flex-1 max-w-3xl mx-auto w-full px-4 py-8 space-y-6">

        {/* ── Alerts ── */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
            {error}
          </div>
        )}
        {success && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm">
            {success}
          </div>
        )}

        {/* ── Overview Card ── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-xl font-bold text-[#0033A0]">Clearance Status</h2>
              {clearance && (
                <p className="text-sm text-gray-500 mt-1">
                  {clearance.requestType} · {clearance.academicYear ?? ''}
                </p>
              )}
            </div>
            <div className="flex items-center gap-3">
              {clearance && requestStatusBadge(clearance.status)}
              {isBlocked && (
                <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-700">
                  🚫 Laptop Blocked
                </span>
              )}
            </div>
          </div>

          {loading ? (
            <div className="text-center py-8 text-gray-400 text-sm">Loading…</div>
          ) : clearance ? (
            <ProgressBar value={progress} clearedCount={clearedCount} totalCount={totalCount} />
          ) : (
            <div className="text-center py-6 text-gray-500 text-sm">
              No active clearance request found.
            </div>
          )}

          {/* Initiate button — shown when no active request */}
          {!loading && !clearance && (
            <button
              onClick={handleInitiate}
              disabled={initiating}
              className="w-full py-3 rounded-xl font-semibold text-white text-sm transition-opacity
                         bg-gradient-to-r from-[#0033A0] to-[#002080]
                         hover:opacity-90 disabled:opacity-60"
            >
              {initiating ? 'Submitting…' : '+ Initiate Clearance Request'}
            </button>
          )}
        </div>

        {/* ── Rejection Reasons ── */}
        {!loading && rejectionReasons.length > 0 && (
          <RejectionReasonsSection reasons={rejectionReasons} />
        )}

        {/* ── Department Cards ── */}
        {!loading && approvals.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <h3 className="text-base font-bold text-gray-800 mb-4 pl-3 border-l-4 border-[#FFD700]">
              Department Approvals
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {approvals.map((approval) => (
                <DepartmentCard key={approval.id} approval={approval} />
              ))}
            </div>
          </div>
        )}

        {/* ── History ── */}
        {history.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <h3 className="text-base font-bold text-gray-800 mb-4 pl-3 border-l-4 border-[#FFD700]">
              Past Clearances
            </h3>
            <div className="space-y-2">
              {history.map((req) => (
                <HistoryCard key={req.id} request={req} />
              ))}
            </div>
          </div>
        )}

      </main>

      <AASTUFooter />
    </div>
  )
}
