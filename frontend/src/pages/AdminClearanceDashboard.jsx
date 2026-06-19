import { useState, useEffect, useCallback, useMemo } from 'react'
import API from '../api/axios'
import { useSocket } from '../context/SocketContext'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts'

// ── Constants ─────────────────────────────────────────────────────────────────

const DEPT_ICONS = {
  REGISTRAR:       '🎓',
  LIBRARY:         '📚',
  FINANCE:         '💰',
  DORM:            '🏠',
  DEPARTMENT:      '🏛️',
  LAPTOP_SECURITY: '💻',
}

const STATUS_COLORS = {
  PENDING:           { bg: 'bg-yellow-50',  border: 'border-yellow-200', text: 'text-yellow-700',  dot: 'bg-yellow-400',  chart: '#f59e0b' },
  PARTIALLY_CLEARED: { bg: 'bg-blue-50',    border: 'border-blue-200',   text: 'text-blue-700',    dot: 'bg-blue-400',    chart: '#3b82f6' },
  CLEARED:           { bg: 'bg-green-50',   border: 'border-green-200',  text: 'text-green-700',   dot: 'bg-green-500',   chart: '#10b981' },
  REJECTED:          { bg: 'bg-red-50',     border: 'border-red-200',    text: 'text-red-700',     dot: 'bg-red-500',     chart: '#ef4444' },
  BLOCKED:           { bg: 'bg-orange-50',  border: 'border-orange-200', text: 'text-orange-700',  dot: 'bg-orange-500',  chart: '#f97316' },
}

const APPROVAL_COLORS = {
  APPROVED: 'bg-green-100 text-green-700',
  REJECTED: 'bg-red-100 text-red-700',
  PENDING:  'bg-yellow-100 text-yellow-700',
  SKIPPED:  'bg-gray-100 text-gray-500',
}

// A request is "delayed" if it has been PENDING or PARTIALLY_CLEARED for > 3 days
const DELAY_THRESHOLD_MS = 3 * 24 * 60 * 60 * 1000

function isDelayed(req) {
  if (req.status !== 'PENDING' && req.status !== 'PARTIALLY_CLEARED') return false
  return Date.now() - new Date(req.requestedAt).getTime() > DELAY_THRESHOLD_MS
}

// ── Small helpers ─────────────────────────────────────────────────────────────

function StatusBadge({ status }) {
  const c = STATUS_COLORS[status] || STATUS_COLORS.PENDING
  const labels = {
    PENDING: 'Pending', PARTIALLY_CLEARED: 'In Progress',
    CLEARED: 'Cleared', REJECTED: 'Rejected', BLOCKED: 'Blocked',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${c.bg} ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {labels[status] || status}
    </span>
  )
}

function ApprovalPip({ status }) {
  const cls = APPROVAL_COLORS[status] || APPROVAL_COLORS.PENDING
  const sym = { APPROVED: '✓', REJECTED: '✕', SKIPPED: '—', PENDING: '·' }
  return (
    <span className={`inline-flex items-center justify-center w-5 h-5 rounded text-xs font-bold ${cls}`} title={status}>
      {sym[status] || '·'}
    </span>
  )
}

function StatCard({ icon, label, value, sub, color = 'blue', onClick, active }) {
  const colors = {
    blue:   'from-blue-500 to-blue-600',
    green:  'from-green-500 to-green-600',
    yellow: 'from-yellow-400 to-yellow-500',
    red:    'from-red-500 to-red-600',
    orange: 'from-orange-400 to-orange-500',
  }
  return (
    <button
      onClick={onClick}
      className={`w-full text-left bg-white rounded-2xl border p-5 transition-all shadow-sm hover:shadow-md
        ${active ? 'ring-2 ring-offset-1 ring-blue-400 border-blue-200' : 'border-gray-100'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${colors[color]} flex items-center justify-center text-white text-lg flex-shrink-0`}>
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-2xl font-bold text-gray-900 leading-none">{value}</p>
          <p className="text-xs font-medium text-gray-500 mt-1">{label}</p>
          {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
        </div>
      </div>
    </button>
  )
}

// ── Filters bar ───────────────────────────────────────────────────────────────

function FiltersBar({ filters, onChange, departments }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-wrap gap-3 items-end">
      <div className="flex flex-col gap-1 min-w-[130px]">
        <label className="text-xs font-medium text-gray-500">From</label>
        <input
          type="date"
          value={filters.dateFrom}
          onChange={e => onChange({ ...filters, dateFrom: e.target.value })}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
        />
      </div>
      <div className="flex flex-col gap-1 min-w-[130px]">
        <label className="text-xs font-medium text-gray-500">To</label>
        <input
          type="date"
          value={filters.dateTo}
          onChange={e => onChange({ ...filters, dateTo: e.target.value })}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
        />
      </div>
      <div className="flex flex-col gap-1 min-w-[150px]">
        <label className="text-xs font-medium text-gray-500">Department</label>
        <select
          value={filters.department}
          onChange={e => onChange({ ...filters, department: e.target.value })}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
        >
          <option value="">All Departments</option>
          {departments.map(d => (
            <option key={d.id} value={d.code}>{d.name}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1 min-w-[150px]">
        <label className="text-xs font-medium text-gray-500">Status</label>
        <select
          value={filters.status}
          onChange={e => onChange({ ...filters, status: e.target.value })}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
        >
          <option value="">All Statuses</option>
          <option value="CLEARED">🟢 Fully Cleared</option>
          <option value="PENDING">🔴 Pending</option>
          <option value="PARTIALLY_CLEARED">In Progress</option>
          <option value="REJECTED">Rejected</option>
          <option value="BLOCKED">Blocked</option>
        </select>
      </div>
      <button
        onClick={() => onChange({ dateFrom: '', dateTo: '', department: '', status: '' })}
        className="px-4 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-500 hover:bg-gray-50 transition-colors"
      >
        Clear
      </button>
    </div>
  )
}

// ── Delayed Alerts ────────────────────────────────────────────────────────────

function DelayedAlerts({ requests, onReset }) {
  const delayed = useMemo(() => requests.filter(isDelayed), [requests])
  if (delayed.length === 0) return null

  return (
    <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-orange-500 text-lg">⚠️</span>
        <h3 className="font-semibold text-orange-800 text-sm">
          {delayed.length} Delayed Request{delayed.length > 1 ? 's' : ''} — pending over 3 days
        </h3>
      </div>
      <div className="space-y-2">
        {delayed.slice(0, 5).map(req => {
          const days = Math.floor((Date.now() - new Date(req.requestedAt).getTime()) / (1000 * 60 * 60 * 24))
          return (
            <div key={req.id} className="flex items-center justify-between bg-white rounded-xl px-4 py-2.5 border border-orange-100 gap-3 flex-wrap">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-sm font-semibold text-gray-800 truncate">{req.studentName || req.studentId}</span>
                <StatusBadge status={req.status} />
                <span className="text-xs text-orange-600 font-medium">{days}d waiting</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">{req.requestType}</span>
                {req.status === 'REJECTED' && (
                  <button
                    onClick={() => onReset(req.id)}
                    className="text-xs px-3 py-1 rounded-lg bg-orange-100 text-orange-700 hover:bg-orange-200 font-medium transition-colors"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          )
        })}
        {delayed.length > 5 && (
          <p className="text-xs text-orange-600 pl-1">+{delayed.length - 5} more delayed requests</p>
        )}
      </div>
    </div>
  )
}

// ── Requests Table ────────────────────────────────────────────────────────────

function RequestsTable({ requests, departments, loading, onReset }) {
  const [page, setPage] = useState(1)
  const pageSize = 15
  const totalPages = Math.ceil(requests.length / pageSize)
  const paged = requests.slice((page - 1) * pageSize, page * pageSize)

  // Reset to page 1 when requests change
  useEffect(() => { setPage(1) }, [requests.length])

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-6 text-center text-gray-400 text-sm">Loading requests…</div>
      </div>
    )
  }

  if (requests.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-10 text-center text-gray-400 text-sm">No clearance requests match the current filters.</div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-gray-800 text-sm">All Clearance Requests</h3>
          <p className="text-xs text-gray-400 mt-0.5">{requests.length} total</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Student</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Type</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Submitted</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Status</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Progress</th>
              {departments.map(d => (
                <th key={d.code} className="text-center px-2 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">
                  {DEPT_ICONS[d.code] || '🏢'}
                </th>
              ))}
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {paged.map(req => {
              const delayed = isDelayed(req)
              const approvalMap = {}
              ;(req.approvals || []).forEach(a => { approvalMap[a.departmentCode] = a.status })
              const pct = req.progressPercentage ?? 0

              return (
                <tr key={req.id} className={`hover:bg-gray-50 transition-colors ${delayed ? 'bg-orange-50/40' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {delayed && <span title="Delayed" className="text-orange-400 text-xs">⚠</span>}
                      <div>
                        <p className="font-medium text-gray-800 text-xs">{req.studentName || '—'}</p>
                        <p className="text-gray-400 text-xs font-mono">{req.studentId}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">{req.requestType}</td>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                    {new Date(req.requestedAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={req.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 min-w-[80px]">
                      <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct === 100 ? 'bg-green-500' : pct > 50 ? 'bg-blue-500' : 'bg-yellow-400'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs text-gray-500 w-8 text-right">{pct}%</span>
                    </div>
                  </td>
                  {departments.map(d => (
                    <td key={d.code} className="px-2 py-3 text-center">
                      <ApprovalPip status={approvalMap[d.code] || 'PENDING'} />
                    </td>
                  ))}
                  <td className="px-4 py-3">
                    {req.status === 'REJECTED' && (
                      <button
                        onClick={() => onReset(req.id)}
                        className="text-xs px-2.5 py-1 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium transition-colors whitespace-nowrap"
                      >
                        Reset
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between bg-gray-50">
          <span className="text-xs text-gray-400">
            Page {page} of {totalPages} · {requests.length} records
          </span>
          <div className="flex gap-1">
            <button
              disabled={page === 1}
              onClick={() => setPage(p => p - 1)}
              className="px-3 py-1 rounded-lg border border-gray-200 text-xs text-gray-500 disabled:opacity-40 hover:bg-white transition-colors"
            >
              ← Prev
            </button>
            <button
              disabled={page === totalPages}
              onClick={() => setPage(p => p + 1)}
              className="px-3 py-1 rounded-lg border border-gray-200 text-xs text-gray-500 disabled:opacity-40 hover:bg-white transition-colors"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Department Performance ────────────────────────────────────────────────────

function DeptPerformanceCard({ metric }) {
  const icon = DEPT_ICONS[metric.departmentCode] || '🏢'
  const approvalRate = metric.totalProcessed > 0
    ? Math.round(((metric.totalProcessed - metric.rejectionCount) / metric.totalProcessed) * 100)
    : null

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-2xl">{icon}</span>
        <div className="min-w-0">
          <p className="font-semibold text-gray-800 text-sm truncate">{metric.departmentName}</p>
          <p className="text-xs text-gray-400">{metric.departmentCode}</p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="bg-gray-50 rounded-xl p-2">
          <p className="text-lg font-bold text-gray-800">{metric.totalProcessed}</p>
          <p className="text-xs text-gray-400">Processed</p>
        </div>
        <div className="bg-red-50 rounded-xl p-2">
          <p className="text-lg font-bold text-red-600">{metric.rejectionCount}</p>
          <p className="text-xs text-gray-400">Rejected</p>
        </div>
        <div className="bg-blue-50 rounded-xl p-2">
          <p className="text-lg font-bold text-blue-600">
            {metric.avgActionTimeHours !== null ? `${metric.avgActionTimeHours}h` : '—'}
          </p>
          <p className="text-xs text-gray-400">Avg Time</p>
        </div>
      </div>
      {approvalRate !== null && (
        <div>
          <div className="flex justify-between text-xs text-gray-500 mb-1">
            <span>Approval rate</span>
            <span className="font-semibold">{approvalRate}%</span>
          </div>
          <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${approvalRate >= 80 ? 'bg-green-500' : approvalRate >= 50 ? 'bg-yellow-400' : 'bg-red-500'}`}
              style={{ width: `${approvalRate}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

// ── Bulk Initiation Modal ─────────────────────────────────────────────────────

function BulkInitiationModal({ onClose, onDone }) {
  const [studentIdsText, setStudentIdsText] = useState('')
  const [academicYear, setAcademicYear] = useState(new Date().getFullYear().toString())
  const [semester, setSemester] = useState('1')
  const [requestType, setRequestType] = useState('GRADUATION')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)

  const handleFileUpload = (e) => {
    const uploadedFile = e.target.files[0]
    if (uploadedFile) {
      setFile(uploadedFile)
      setError('')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const formData = new FormData()
      if (file) {
        formData.append('file', file)
      } else if (studentIdsText.trim()) {
        formData.append('csv', studentIdsText.trim())
      } else {
        throw new Error('Please provide student IDs via text or CSV file.')
      }

      formData.append('academicYear', academicYear)
      formData.append('semester', semester)
      formData.append('requestType', requestType)

      const res = await API.post('/clearance/auto-verify/bulk', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      
      onDone(res.data)
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Bulk initiation failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-5 overflow-y-auto max-h-[90vh]">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-bold text-gray-800 text-lg">Bulk Clearance Initiation</h2>
            <p className="text-sm text-gray-500">Initiate clearance for multiple students at once.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-gray-600 uppercase">Academic Year</label>
              <input
                type="text"
                value={academicYear}
                onChange={e => setAcademicYear(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-300 outline-none"
                placeholder="2025/26"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-gray-600 uppercase">Semester</label>
              <select
                value={semester}
                onChange={e => setSemester(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-300 outline-none"
              >
                <option value="1">Semester 1</option>
                <option value="2">Semester 2</option>
                <option value="SUMMER">Summer</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-gray-600 uppercase">Request Type</label>
            <select
              value={requestType}
              onChange={e => setRequestType(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-300 outline-none"
            >
              <option value="GRADUATION">Graduation</option>
              <option value="WITHDRAWAL">Withdrawal</option>
              <option value="TRANSFER">Transfer</option>
              <option value="OTHER">Other</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-gray-600 uppercase">Student IDs (CSV or Text)</label>
            <div className="space-y-3">
              <textarea
                value={studentIdsText}
                onChange={e => { setStudentIdsText(e.target.value); if(e.target.value) setFile(null); }}
                placeholder="Paste student IDs separated by commas or newlines..."
                rows={4}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-300 outline-none resize-none"
                disabled={!!file}
              />
              <div className="relative">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-gray-100"></div>
                  <span className="text-[10px] font-bold text-gray-300 uppercase">OR</span>
                  <div className="h-px flex-1 bg-gray-100"></div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleFileUpload}
                  id="bulk-file-upload"
                  className="hidden"
                />
                <label
                  htmlFor="bulk-file-upload"
                  className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed rounded-xl cursor-pointer transition-colors
                    ${file ? 'border-green-200 bg-green-50 text-green-700' : 'border-gray-200 hover:border-blue-300 hover:bg-blue-50 text-gray-500'}`}
                >
                  <span>{file ? '📄 ' + file.name : '📤 Upload CSV File'}</span>
                </label>
                {file && (
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={loading || (!file && !studentIdsText.trim())}
              className="flex-1 py-3 rounded-xl bg-[#0033A0] text-white font-bold text-sm hover:bg-blue-800 disabled:opacity-50 transition-all shadow-md"
            >
              {loading ? 'Processing…' : '🚀 Initiate Bulk Clearance'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Charts ────────────────────────────────────────────────────────────────────

function StatusPieChart({ statusCounts }) {
  const data = Object.entries(statusCounts)
    .filter(([, v]) => v > 0)
    .map(([status, value]) => ({
      name: status.replace('_', ' '),
      value,
      color: STATUS_COLORS[status]?.chart || '#94a3b8',
    }))

  if (data.length === 0) return (
    <div className="flex items-center justify-center h-48 text-gray-400 text-sm">No data</div>
  )

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
          {data.map((entry, i) => <Cell key={i} fill={entry.color} />)}
        </Pie>
        <Tooltip formatter={(v, n) => [v, n]} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  )
}

function DeptBarChart({ departmentMetrics }) {
  const data = departmentMetrics.map(m => ({
    name: m.departmentCode,
    Processed: m.totalProcessed,
    Rejected: m.rejectionCount,
  }))

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} barSize={14} barGap={2}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
        <Tooltip />
        <Bar dataKey="Processed" fill="#3b82f6" radius={[3, 3, 0, 0]} />
        <Bar dataKey="Rejected"  fill="#ef4444" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function AdminClearanceDashboard() {
  const { socket } = useSocket()
  const [analytics, setAnalytics]       = useState(null)
  const [departments, setDepartments]   = useState([])
  const [requests, setRequests]         = useState([])
  const [loadingAnalytics, setLoadingAnalytics] = useState(true)
  const [loadingRequests, setLoadingRequests]   = useState(true)
  const [error, setError]               = useState('')
  const [resetMsg, setResetMsg]         = useState('')
  const [activeStatFilter, setActiveStatFilter] = useState('')

  // Bulk processing state
  const [bulkJob, setBulkJob] = useState(null)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [bulkReport, setBulkReport] = useState(null)

  const [filters, setFilters] = useState({
    dateFrom: '', dateTo: '', department: '', status: '',
  })

  // Fetch analytics + departments
  const fetchAnalytics = useCallback(async () => {
    setLoadingAnalytics(true)
    try {
      const params = {}
      if (filters.dateFrom) params.dateFrom = filters.dateFrom
      if (filters.dateTo)   params.dateTo   = filters.dateTo

      const [analyticsRes, deptsRes] = await Promise.all([
        API.get('/clearance/analytics', { params }),
        API.get('/clearance/departments'),
      ])
      setAnalytics(analyticsRes.data)
      setDepartments(deptsRes.data.departments || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load analytics.')
    } finally {
      setLoadingAnalytics(false)
    }
  }, [filters.dateFrom, filters.dateTo])

  // Fetch all requests
  const fetchRequests = useCallback(async () => {
    setLoadingRequests(true)
    try {
      const params = { pageSize: 500 }
      if (filters.dateFrom)   params.dateFrom   = filters.dateFrom
      if (filters.dateTo)     params.dateTo     = filters.dateTo
      if (filters.status)     params.status     = filters.status
      if (filters.department) params.departmentId = filters.department

      const res = await API.get('/clearance/requests', { params })
      setRequests(res.data.data || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load requests.')
    } finally {
      setLoadingRequests(false)
    }
  }, [filters])

  useEffect(() => { fetchAnalytics() }, [fetchAnalytics])
  useEffect(() => { fetchRequests()  }, [fetchRequests])

  useEffect(() => {
    if (!socket) return

    socket.on('bulk:verification:progress', (data) => {
      setBulkJob(data)
    })

    socket.on('bulk:verification:completed', (data) => {
      setBulkJob(data)
      setTimeout(() => setBulkJob(null), 5000)
      fetchRequests()
      fetchAnalytics()
    })

    return () => {
      socket.off('bulk:verification:progress')
      socket.off('bulk:verification:completed')
    }
  }, [socket, fetchRequests, fetchAnalytics])

  const handleBulkAutoVerify = async () => {
    if (!window.confirm('Start auto-verification for all pending clearance requests?')) return
    try {
      setResetMsg('Initiating bulk auto-verification...')
      await API.post('/clearance/auto-verify/bulk')
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to initiate bulk verification.')
    }
  }

  // Stat card click → filter by status
  const handleStatClick = (status) => {
    const next = activeStatFilter === status ? '' : status
    setActiveStatFilter(next)
    setFilters(f => ({ ...f, status: next }))
  }

  // Reset a rejected request
  const handleReset = async (requestId) => {
    setResetMsg('')
    try {
      await API.post(`/clearance/reset/${requestId}`)
      setResetMsg('Request reset successfully.')
      fetchRequests()
      fetchAnalytics()
    } catch (err) {
      setResetMsg(err.response?.data?.message || 'Reset failed.')
    }
  }

  const sc = analytics?.statusCounts || {}
  const dm = analytics?.departmentMetrics || []

  const totalRequests = Object.values(sc).reduce((a, b) => a + b, 0)
  const pending       = (sc.PENDING || 0) + (sc.PARTIALLY_CLEARED || 0)
  const completed     = sc.CLEARED || 0
  const delayed       = requests.filter(isDelayed).length

  // Filtered requests for table (stat filter already applied via API, but department filter
  // may need client-side refinement since the API filters by departmentId not code)
  const tableRequests = useMemo(() => {
    if (!filters.department) return requests
    return requests.filter(r =>
      (r.approvals || []).some(a => a.departmentCode === filters.department)
    )
  }, [requests, filters.department])

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-bold text-[#0033A0]">Clearance Monitoring</h1>
            <p className="text-sm text-gray-400 mt-0.5">Admin overview of all student clearance requests</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowBulkModal(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-sm"
            >
              📤 Bulk Initiate
            </button>
            <button
              onClick={handleBulkAutoVerify}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm"
            >
              ⚡ Auto-Verify All
            </button>
            <button
              onClick={() => { fetchAnalytics(); fetchRequests() }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors"
            >
              🔄 Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">

        {/* Bulk Report Summary */}
        {bulkReport && (
          <div className="bg-white border border-green-100 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-gray-800">Bulk Initiation Report</h3>
              <button onClick={() => setBulkReport(null)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3 bg-gray-50 rounded-xl">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Input Count</p>
                <p className="text-xl font-bold text-gray-800">{bulkReport.stats.inputCount}</p>
              </div>
              <div className="p-3 bg-green-50 rounded-xl">
                <p className="text-[10px] font-bold text-green-600 uppercase">Created</p>
                <p className="text-xl font-bold text-green-700">{bulkReport.stats.createdRequestsCount}</p>
              </div>
              <div className="p-3 bg-yellow-50 rounded-xl">
                <p className="text-[10px] font-bold text-yellow-600 uppercase">Skipped</p>
                <p className="text-xl font-bold text-yellow-700">{bulkReport.stats.skippedCount}</p>
              </div>
              <div className="p-3 bg-red-50 rounded-xl">
                <p className="text-[10px] font-bold text-red-600 uppercase">Invalid</p>
                <p className="text-xl font-bold text-red-700">{bulkReport.stats.invalidFormatCount}</p>
              </div>
            </div>
            {bulkReport.skipped?.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wide">Skipped Students</p>
                <div className="max-h-32 overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-50">
                  {bulkReport.skipped.map((s, i) => (
                    <div key={i} className="px-3 py-2 flex justify-between items-center text-xs">
                      <span className="font-mono text-gray-600">{s.studentId}</span>
                      <span className="text-gray-400 italic">{s.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bulk Job Progress */}
        {bulkJob && (
          <div className="bg-white border border-blue-100 rounded-2xl p-5 shadow-sm animate-pulse">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 text-blue-600">
                  {bulkJob.status === 'COMPLETED' ? '✅' : '⚡'}
                </span>
                <div>
                  <h3 className="text-sm font-bold text-gray-800">
                    {bulkJob.status === 'COMPLETED' ? 'Bulk Verification Completed' : 'Bulk Verification in Progress...'}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {bulkJob.processed} of {bulkJob.total} students processed
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold text-blue-600">{bulkJob.percentage}%</span>
            </div>
            <div className="w-full h-2 bg-blue-50 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-500"
                style={{ width: `${bulkJob.percentage}%` }}
              />
            </div>
          </div>
        )}

        {/* Alerts */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
            {error}
          </div>
        )}
        {resetMsg && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm">
            {resetMsg}
          </div>
        )}

        {/* Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard
            icon="🟢" label="Fully Cleared Students" value={loadingAnalytics ? '…' : completed}
            color="green"
            onClick={() => handleStatClick('CLEARED')}
            active={activeStatFilter === 'CLEARED'}
          />
          <StatCard
            icon="🔴" label="Pending / In Progress" value={loadingAnalytics ? '…' : pending}
            sub={`${sc.PENDING || 0} pending · ${sc.PARTIALLY_CLEARED || 0} in progress`}
            color="yellow"
            onClick={() => handleStatClick('PENDING')}
            active={activeStatFilter === 'PENDING'}
          />
          <StatCard
            icon="📋" label="Total Requests" value={loadingAnalytics ? '…' : totalRequests}
            color="blue"
            onClick={() => handleStatClick('')}
            active={activeStatFilter === ''}
          />
          <StatCard
            icon="⚠️" label="Delayed (3+ days)" value={loadingRequests ? '…' : delayed}
            color="orange"
            onClick={() => handleStatClick('')}
            active={false}
          />
        </div>

        {/* Filters */}
        <FiltersBar filters={filters} onChange={setFilters} departments={departments} />

        {/* Delayed Alerts */}
        <DelayedAlerts requests={tableRequests} onReset={handleReset} />

        {/* Charts row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h3 className="font-semibold text-gray-800 text-sm mb-1 pl-3 border-l-4 border-[#FFD700]">
              Requests by Status
            </h3>
            <p className="text-xs text-gray-400 mb-3 pl-3">Distribution across all statuses</p>
            {loadingAnalytics
              ? <div className="h-48 flex items-center justify-center text-gray-400 text-sm">Loading…</div>
              : <StatusPieChart statusCounts={sc} />
            }
          </div>
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h3 className="font-semibold text-gray-800 text-sm mb-1 pl-3 border-l-4 border-[#FFD700]">
              Department Activity
            </h3>
            <p className="text-xs text-gray-400 mb-3 pl-3">Processed vs rejected per department</p>
            {loadingAnalytics
              ? <div className="h-48 flex items-center justify-center text-gray-400 text-sm">Loading…</div>
              : <DeptBarChart departmentMetrics={dm} />
            }
          </div>
        </div>

        {/* Department Performance Cards */}
        {dm.length > 0 && (
          <div>
            <h3 className="font-semibold text-gray-700 text-sm mb-3">Department Performance</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {dm.map(m => <DeptPerformanceCard key={m.departmentId} metric={m} />)}
            </div>
          </div>
        )}

        {/* Requests Table */}
        <RequestsTable
          requests={tableRequests}
          departments={departments}
          loading={loadingRequests}
          onReset={handleReset}
        />

      </div>

      {showBulkModal && (
        <BulkInitiationModal
          onClose={() => setShowBulkModal(false)}
          onDone={(report) => {
            setShowBulkModal(false)
            setBulkReport(report)
            fetchRequests()
            fetchAnalytics()
          }}
        />
      )}
    </div>
  )
}
