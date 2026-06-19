import { useState, useEffect, useMemo, useCallback } from 'react'
import { ClipboardList, Settings } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useSocket } from '../context/SocketContext'
import API from '../api/axios'
import {
  lookupLaptop,
  verifyLaptop,
  logEntry,
  logExit,
  blockLaptop,
  fetchLogs,
  fetchTodayStats,
  fetchNotifications,
} from '../api/gate'
import GuardSidebar from '../components/guard/GuardSidebar'
import GuardTopNav from '../components/guard/GuardTopNav'
import GuardSummaryCards from '../components/guard/GuardSummaryCards'
import GuardDecisionBanner from '../components/guard/GuardDecisionBanner'
import VerificationGrid from '../components/guard/VerificationGrid'
import GuardRecentActivity from '../components/guard/GuardRecentActivity'
import GuardNotificationDrawer, { NotificationFeed } from '../components/guard/GuardNotificationDrawer'
import QuickTools from '../components/guard/QuickTools'
import BlockReasonModal from '../components/guard/BlockReasonModal'
import GuardRegisterLaptopForm from '../components/guard/GuardRegisterLaptopForm'
import { GuestRegistrationForm, GuestCard, GuestResults } from '../components/guard/GuestForms'
import ClearanceVerificationCard from '../components/guard/ClearanceVerificationCard'
import {
  getStudentId,
  deriveClearance,
  getRecommendation,
  buildRecentRows,
  mapApiNotification,
  mapNotificationTone,
} from '../components/guard/utils'

export default function GuardDashboard() {
  const { user, logout } = useAuth()
  const { socket, isConnected } = useSocket()
  const navigate = useNavigate()

  const [activeView, setActiveView] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  )
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [searchType, setSearchType] = useState('code')
  const [record, setRecord] = useState(null)
  const [guestList, setGuestList] = useState([])
  const [clearance, setClearance] = useState(null)
  const [clearanceLoading, setClearanceLoading] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const [searching, setSearching] = useState(false)
  const [actionMsg, setActionMsg] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionLoading, setActionLoading] = useState(null)
  const [logs, setLogs] = useState([])
  const [stats, setStats] = useState(null)
  const [statsLoading, setStatsLoading] = useState(true)
  const [showScanner, setShowScanner] = useState(false)
  const [blockReasonModal, setBlockReasonModal] = useState(false)
  const [notifications, setNotifications] = useState([])

  const studentId = getStudentId(record)
  const clearanceState = useMemo(() => deriveClearance(record, clearance), [record, clearance])
  const recommendation = useMemo(() => getRecommendation(record, clearanceState), [record, clearanceState])
  const recentRows = useMemo(() => buildRecentRows(logs), [logs])

  const loadLogs = useCallback(async () => {
    try {
      const res = await fetchLogs()
      setLogs(res.data.slice(0, 10))
    } catch {
      /* non-critical */
    }
  }, [])

  const loadStats = useCallback(async () => {
    setStatsLoading(true)
    try {
      const res = await fetchTodayStats()
      setStats(res.data)
    } catch {
      setStats(null)
    } finally {
      setStatsLoading(false)
    }
  }, [])

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetchNotifications()
      setNotifications(res.data.slice(0, 20).map(mapApiNotification))
    } catch {
      setNotifications([])
    }
  }, [])

  useEffect(() => {
    loadLogs()
    loadStats()
    loadNotifications()
  }, [loadLogs, loadStats, loadNotifications])

  const fetchClearance = useCallback(async (id) => {
    if (!id) return
    setClearanceLoading(true)
    try {
      const res = await API.get(`/holds/student/${encodeURIComponent(id)}`)
      setClearance(res.data)
    } catch {
      setClearance(null)
    } finally {
      setClearanceLoading(false)
    }
  }, [])

  const patchRecordClearance = useCallback((data) => {
    setRecord((prev) => {
      if (!prev || prev.type === 'guest') return prev
      const sid = getStudentId(prev)
      if (sid && data.studentId && sid !== data.studentId) return prev
      return {
        ...prev,
        clearanceStatus: {
          isFullyCleared: data.isFullyCleared,
          activeHoldsCount: data.activeHoldsCount ?? data.activeHolds ?? 0,
          hasCriticalHold: data.hasCriticalHold ?? false,
          hasPendingApproval: data.hasPendingApproval ?? false,
          holds: data.holds || [],
          message: data.message,
        },
      }
    })
    if (data.studentId) {
      setClearance({
        isFullyCleared: data.isFullyCleared,
        activeHoldsCount: data.activeHoldsCount ?? data.activeHolds ?? 0,
        hasPendingApproval: data.hasPendingApproval ?? false,
        activeHolds: (data.holds || []).map((h) => ({
          departmentName: h.departmentName || h.office,
          departmentCode: h.departmentCode,
          reason: h.reason,
          severity: h.severity,
          isActive: true,
        })),
        message: data.message,
        status: data.status,
      })
    }
  }, [])

  useEffect(() => {
    if (!socket) return

    const handleClearanceUpdate = (data) => {
      const tone = mapNotificationTone(data.eventType, data.isFullyCleared)
      const title =
        data.eventType === 'HOLD_PLACED'
          ? 'New Department Hold'
          : data.eventType === 'HOLD_REMOVED'
            ? 'Hold Removed'
            : data.isFullyCleared
              ? 'Student Fully Cleared'
              : 'Clearance Update'

      setNotifications((prev) => [
        {
          id: `ws-${Date.now()}-${Math.random()}`,
          tone,
          title,
          body: `${data.studentName || data.studentId} — ${data.message}`,
        },
        ...prev,
      ].slice(0, 20))

      if (studentId && data.studentId === studentId) {
        patchRecordClearance(data)
      }
      loadStats()
    }

    socket.on('clearance-update', handleClearanceUpdate)
    return () => socket.off('clearance-update', handleClearanceUpdate)
  }, [socket, studentId, patchRecordClearance, loadStats])

  const handleNavigate = (id, opts = {}) => {
    if (opts.closeSidebar) {
      setSidebarOpen(false)
      return
    }
    if (id) {
      setActiveView(id)
      if (window.innerWidth < 1024) setSidebarOpen(false)
    }
  }

  const handleSearch = async (e, override = {}) => {
    e?.preventDefault()
    const type = override.searchType || searchType
    const value = (override.query ?? query).trim()
    if (!value) return

    setActiveView('scan')
    setSearching(true)
    setLookupError('')
    setRecord(null)
    setGuestList([])
    setClearance(null)
    setActionMsg('')
    setActionError('')

    try {
      const params =
        type === 'code'
          ? { code: value }
          : type === 'guestName'
            ? { guestName: value }
            : type === 'serialNumber'
              ? { serialNumber: value }
              : { studentId: value }

      const res = await lookupLaptop(params)
      if (res.data.type === 'guestList') {
        if (res.data.results.length === 0) setLookupError('No guests found with that name.')
        else setGuestList(res.data.results)
      } else {
        setRecord(res.data)
        const id = getStudentId(res.data)
        if (id) fetchClearance(id)
      }
    } catch (err) {
      setLookupError(err.response?.data?.message || 'No record found.')
    } finally {
      setSearching(false)
    }
  }

  const handleQRDetected = (code) => {
    setShowScanner(false)
    setSearchType('code')
    setQuery(code)
    handleSearch(null, { searchType: 'code', query: code })
  }

  const refreshRecord = async () => {
    if (!record) return
    const params =
      record.type === 'guest'
        ? { code: record.guest_code }
        : record.qr_code
          ? { code: record.qr_code }
          : record.serial_number
            ? { serialNumber: record.serial_number }
            : { studentId: studentId }

    try {
      const res = await lookupLaptop(params)
      setRecord(res.data)
      if (getStudentId(res.data)) fetchClearance(getStudentId(res.data))
      loadLogs()
      loadStats()
    } catch {
      /* ignore */
    }
  }

  const doLaptopAction = async (type, apiFn, reason) => {
    if (!record) return
    setActionLoading(type)
    setActionMsg('')
    setActionError('')
    try {
      await apiFn(record.id, reason)
      await refreshRecord()
      setActionMsg(`${type.charAt(0).toUpperCase() + type.slice(1)} successful.`)
    } catch (err) {
      setActionError(err.response?.data?.message || `${type} failed.`)
    } finally {
      setActionLoading(null)
    }
  }

  const selectGuest = (guest) => {
    setRecord({ ...guest, type: 'guest' })
    setGuestList([])
    setLookupError('')
  }

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const showVerificationTools = ['dashboard', 'scan', 'clearance'].includes(activeView)

  const renderAlerts = () => (
    <>
      {lookupError && (
        <div className="p-3 rounded-lg bg-red-50 text-red-800 border border-red-200 text-sm font-bold">{lookupError}</div>
      )}
      {actionMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-sm font-bold">{actionMsg}</div>
      )}
      {actionError && (
        <div className="p-3 rounded-lg bg-red-50 text-red-800 border border-red-200 text-sm font-bold">{actionError}</div>
      )}
    </>
  )

  const renderVerificationBlock = () => (
    <>
      <GuardDecisionBanner recommendation={recommendation} loading={clearanceLoading} />
      {renderAlerts()}
      {guestList.length > 0 && <GuestResults guests={guestList} onSelect={selectGuest} />}
      {record?.type === 'guest' ? (
        <GuestCard guest={record} onRefresh={refreshRecord} />
      ) : activeView === 'clearance' ? (
        <ClearanceVerificationCard clearanceState={clearanceState} />
      ) : (
        <VerificationGrid
          record={record}
          clearanceState={clearanceState}
          onVerify={() => doLaptopAction('verify', verifyLaptop)}
          onEntry={() => doLaptopAction('entry', logEntry)}
          onExit={() => doLaptopAction('exit', logExit)}
          onBlock={() => setBlockReasonModal(true)}
          actionLoading={actionLoading}
        />
      )}
    </>
  )

  const renderMainContent = () => {
    if (activeView === 'guest') return <GuestRegistrationForm onSuccess={() => { loadLogs(); loadStats() }} />
    if (activeView === 'laptop') return <GuardRegisterLaptopForm />
    if (activeView === 'logs') return <GuardRecentActivity rows={recentRows} full />
    if (activeView === 'notifications') return <NotificationFeed notifications={notifications} />
    if (activeView === 'incidents' || activeView === 'settings') {
      return (
        <div className="rounded-xl border border-slate-200 bg-white/90 p-8 shadow-lg text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-50 text-[#0B2A8A] mb-4">
            {activeView === 'incidents' ? <ClipboardList size={24} /> : <Settings size={24} />}
          </div>
          <h2 className="font-bold text-slate-900 text-lg">
            {activeView === 'incidents' ? 'Incident Reports' : 'Settings'}
          </h2>
          <p className="text-sm text-slate-500 mt-2">This operations area is ready for the next workflow module.</p>
        </div>
      )
    }

    if (activeView === 'dashboard') {
      return (
        <>
          <GuardSummaryCards stats={stats} loading={statsLoading} />
          {renderVerificationBlock()}
          <GuardRecentActivity rows={recentRows} />
        </>
      )
    }

    if (activeView === 'scan') {
      return (
        <>
          <QuickTools
            searchType={searchType}
            setSearchType={setSearchType}
            showScanner={showScanner}
            setShowScanner={setShowScanner}
            onDetected={handleQRDetected}
          />
          {renderVerificationBlock()}
        </>
      )
    }

    if (activeView === 'clearance') {
      return (
        <>
          {renderAlerts()}
          {record ? (
            renderVerificationBlock()
          ) : (
            <ClearanceVerificationCard clearanceState={clearanceState} />
          )}
        </>
      )
    }

    return null
  }

  return (
    <div className="guard-soc-page min-h-screen flex bg-[#F8FAFC] text-slate-900 font-sans">
      <GuardSidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        sidebarOpen={sidebarOpen}
        user={user}
        isConnected={isConnected}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <GuardTopNav
          query={query}
          setQuery={setQuery}
          searchType={searchType}
          setSearchType={setSearchType}
          searching={searching}
          onSearch={handleSearch}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          notificationsCount={notifications.length}
          onOpenNotifications={() => setNotificationsOpen(true)}
          isConnected={isConnected}
          user={user}
          onLogout={handleLogout}
          onNavigate={handleNavigate}
        />

        <main className="p-4 lg:p-6 flex flex-col gap-4">
          {showVerificationTools && activeView === 'dashboard' && (
            <QuickTools
              searchType={searchType}
              setSearchType={setSearchType}
              showScanner={showScanner}
              setShowScanner={setShowScanner}
              onDetected={handleQRDetected}
            />
          )}
          {renderMainContent()}
        </main>
      </div>

      {notificationsOpen && (
        <GuardNotificationDrawer
          notifications={notifications}
          onClose={() => setNotificationsOpen(false)}
          onDismiss={(id) => setNotifications((prev) => prev.filter((item) => item.id !== id))}
        />
      )}

      {blockReasonModal && (
        <BlockReasonModal
          laptop={record}
          onCancel={() => setBlockReasonModal(false)}
          onConfirm={(reason) => {
            setBlockReasonModal(false)
            doLaptopAction('block', blockLaptop, reason)
          }}
        />
      )}
    </div>
  )
}
