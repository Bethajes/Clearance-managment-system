import { useState, useEffect, useCallback } from 'react'
import { 
  Laptop, 
  GraduationCap, 
  AlertCircle, 
  ShieldCheck, 
  Plus,
  ArrowRight,
  Clock,
  CheckCircle2,
  Bell
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import API from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import { useSocket } from '../../context/SocketContext'
import WelcomeCard from '../../components/student/WelcomeCard'
import StatCard from '../../components/student/StatCard'
import OfficeCard from '../../components/student/OfficeCard'
import NotificationItem from '../../components/student/NotificationItem'
import ClearanceTimeline from '../../components/student/ClearanceTimeline'

const CircularProgress = ({ percentage, size = 120, strokeWidth = 10 }) => {
  const radius = (size - strokeWidth) / 2
  const circumference = radius * 2 * Math.PI
  const offset = circumference - (percentage / 100) * circumference

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg className="transform -rotate-90" width={size} height={size}>
        <circle
          className="text-gray-100"
          strokeWidth={strokeWidth}
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
        <circle
          className="text-aastu-blue transition-all duration-1000 ease-out"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-2xl font-black text-gray-800">{percentage}%</span>
        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">Progress</span>
      </div>
    </div>
  )
}

export default function DashboardHome() {
  const { user } = useAuth()
  const { socket } = useSocket()
  const navigate = useNavigate()
  const [laptops, setLaptops] = useState([])
  const [clearance, setClearance] = useState(null)
  const [loading, setLoading] = useState(true)
  const notifications = [
    { id: 1, type: 'CLEARANCE', title: 'Clearance Approved', message: 'The Library has approved your clearance request.', time: '2 hours ago', unread: true },
    { id: 2, type: 'LAPTOP', title: 'New Laptop Registered', message: 'Dell Latitude 5520 was successfully registered.', time: '5 hours ago', unread: false },
    { id: 3, type: 'SECURITY', title: 'Security Alert', message: 'Your laptop was scanned at Gate 2.', time: 'Yesterday', unread: false },
  ]

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      const [laptopsRes, clearanceRes] = await Promise.all([
        API.get('/laptops/my'),
        API.get(`/clearance/status/${user?.studentId}`).catch(() => ({ data: null }))
      ])
      setLaptops(laptopsRes.data)
      if (clearanceRes.data) {
        setClearance(clearanceRes.data.request ?? clearanceRes.data)
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err)
    } finally {
      setLoading(false)
    }
  }, [user?.studentId])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  useEffect(() => {
    if (!socket || !user?.studentId) return

    socket.emit('clearance:subscribe', { studentId: user.studentId })

    socket.on('clearance-update', (data) => {
      if (data.studentId === user.studentId) fetchData()
    })
    socket.on('verification:status-changed', () => fetchData())
    socket.on('verification:completed', () => fetchData())

    socket.on('notification:new', (data) => {
      // Could add to a local notification state here
      console.log('New notification:', data)
    })

    return () => {
      socket.emit('clearance:unsubscribe', { studentId: user.studentId })
      socket.off('clearance-update')
      socket.off('verification:status-changed')
      socket.off('verification:completed')
      socket.off('notification:new')
    }
  }, [socket, user?.studentId, fetchData])

  const isFullyCleared = clearance?.isFullyCleared ?? clearance?.status === 'FULLY_CLEARED'
  const activeHoldCount = clearance?.activeHoldsCount ?? (clearance?.approvals || []).filter(a => a.status === 'HOLD').length

  if (loading) {
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-64 bg-gray-100 rounded-3xl"></div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-32 bg-gray-100 rounded-2xl"></div>)}
        </div>
        <div className="h-96 bg-gray-100 rounded-3xl"></div>
      </div>
    )
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Welcome Section */}
      <WelcomeCard user={user} clearance={clearance} onNavigate={() => navigate('/student/clearance')} />

      {clearance?.blocked && (
        <div className="bg-amber-50 border border-amber-200 p-6 rounded-3xl flex items-center gap-4 text-amber-800 shadow-sm animate-pulse">
          <div className="w-12 h-12 bg-amber-100 rounded-2xl flex items-center justify-center shrink-0">
            <AlertCircle className="text-amber-600" size={24} />
          </div>
          <div>
            <h3 className="font-bold text-lg leading-tight">Clearance Blocked</h3>
            <p className="text-sm opacity-80 mt-1">Your clearance process is on hold due to a laptop security issue. Visit the Laptop Security department to resolve this.</p>
          </div>
          <button 
            onClick={() => navigate('/student/clearance')}
            className="ml-auto px-4 py-2 bg-amber-600 text-white rounded-xl font-bold text-xs hover:bg-amber-700 transition-all"
          >
            View Details
          </button>
        </div>
      )}

      {/* Analytics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div onClick={() => navigate('/student/laptops')} className="cursor-pointer">
          <StatCard 
            title="Registered Laptops" 
            value={laptops.length} 
            subtext="Devices" 
            icon={Laptop} 
            color="blue" 
            trend="+1"
          />
        </div>
        <div onClick={() => navigate('/student/clearance')} className="cursor-pointer">
          <StatCard 
            title="Clearance Status" 
            value={isFullyCleared ? 'Cleared' : `${activeHoldCount} Hold${activeHoldCount !== 1 ? 's' : ''}`} 
            subtext={isFullyCleared ? 'No obligations' : 'Action required'} 
            icon={GraduationCap} 
            color="indigo" 
          />
        </div>
        <div onClick={() => navigate('/student/clearance')} className="cursor-pointer">
          <StatCard 
            title="Active Holds" 
            value={activeHoldCount} 
            subtext="Unresolved obligations" 
            icon={AlertCircle} 
            color="gold" 
          />
        </div>
        <div onClick={() => navigate('/student/security')} className="cursor-pointer">
          <StatCard 
            title="Security Status" 
            value={laptops.some(l => l.status === 'VERIFIED') ? 'Secure' : 'Pending'} 
            subtext="Gate verified" 
            icon={ShieldCheck} 
            color="green" 
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Content: Clearance & Laptops */}
        <div className="lg:col-span-2 space-y-8">
          {/* Academic Clearance Section */}
          <section className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-800">Academic Clearance</h2>
              <button 
                onClick={() => navigate('/student/clearance')}
                className="text-sm font-bold text-aastu-blue flex items-center gap-2 hover:gap-3 transition-all"
              >
                Full Status <ArrowRight size={16} />
              </button>
            </div>

            {clearance ? (
              <div className="space-y-6">
                <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm flex flex-col md:flex-row items-center gap-8">
                  <CircularProgress percentage={clearance?.progressPercentage || (isFullyCleared ? 100 : 0)} />
                  <div className="flex-1 text-center md:text-left">
                    <h3 className="text-lg font-bold text-gray-800 mb-1">
                      {isFullyCleared ? '🟢 Fully Cleared' : '🔴 Clearance Holds Detected'}
                    </h3>
                    <p className="text-sm text-gray-500 mb-4">
                      {isFullyCleared
                        ? 'You have no pending obligations. Every office has cleared you by default.'
                        : `You have ${activeHoldCount} active hold${activeHoldCount !== 1 ? 's' : ''}. Visit the offices below to resolve them.`}
                    </p>
                    <div className="flex flex-wrap justify-center md:justify-start gap-3">
                      <span className="px-3 py-1 bg-emerald-50 text-emerald-600 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <CheckCircle2 size={12} /> {(clearance?.approvals || []).filter(a => a.status === 'APPROVED').length} Cleared
                      </span>
                      {activeHoldCount > 0 && (
                        <span className="px-3 py-1 bg-rose-50 text-rose-600 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                          <AlertCircle size={12} /> {activeHoldCount} On Hold
                        </span>
                      )}
                    </div>
                  </div>
                  <button 
                    onClick={() => navigate('/student/clearance')}
                    className="px-6 py-2.5 border-2 border-aastu-blue text-aastu-blue rounded-xl font-bold text-sm hover:bg-aastu-blue hover:text-white transition-all"
                  >
                    View Details
                  </button>
                </div>
                <ClearanceTimeline approvals={clearance?.approvals || []} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(clearance?.approvals || []).slice(0, 4).map(approval => (
                    <OfficeCard key={approval.departmentId || approval.departmentCode} approval={approval} />
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-white p-12 rounded-3xl border border-dashed border-gray-200 text-center">
                <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="text-emerald-600" size={32} />
                </div>
                <h3 className="text-lg font-bold text-gray-800 mb-2">Fully Cleared by Default</h3>
                <p className="text-gray-500 text-sm max-w-xs mx-auto mb-6">
                  You are cleared for all offices unless an issue is flagged. No action is required on your part.
                </p>
                <button 
                  onClick={() => navigate('/student/clearance')}
                  className="px-8 py-3 bg-aastu-blue text-white rounded-xl font-bold shadow-lg shadow-aastu-blue/20 hover:bg-blue-700 transition-all"
                >
                  View Clearance Status
                </button>
              </div>
            )}
          </section>

          {/* Laptops Preview */}
          <section className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-800">My Laptops</h2>
              <button className="text-sm font-bold text-aastu-blue flex items-center gap-2 hover:gap-3 transition-all">
                Manage All <ArrowRight size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {laptops.length > 0 ? (
                laptops.slice(0, 2).map(laptop => (
                  <div key={laptop.id} className="bg-white p-4 rounded-2xl border border-gray-100 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-gray-50 rounded-xl flex items-center justify-center">
                        <Laptop className="text-aastu-blue" size={24} />
                      </div>
                      <div>
                        <h4 className="font-bold text-gray-800 text-sm">{laptop.brand} {laptop.model}</h4>
                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{laptop.serial_number}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        laptop.verification_status === 'VERIFIED' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                      }`}>
                        {laptop.verification_status}
                      </span>
                      <button className="p-2 text-gray-400 hover:text-aastu-blue hover:bg-gray-50 rounded-lg transition-all">
                        <ArrowRight size={18} />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="bg-white p-8 rounded-2xl border border-dashed border-gray-200 text-center">
                  <p className="text-gray-400 text-sm mb-4">No laptops registered.</p>
                  <button className="text-aastu-blue font-bold text-sm flex items-center gap-2 mx-auto">
                    <Plus size={16} /> Register New Laptop
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Sidebar: Notifications & Quick Actions */}
        <div className="space-y-8">
          <section className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-800">Notifications</h2>
              <button 
                onClick={() => navigate('/student/notifications')}
                className="text-xs font-bold text-aastu-blue uppercase tracking-widest hover:underline"
              >
                View All
              </button>
            </div>
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm divide-y divide-gray-50 overflow-hidden">
              {notifications.map(n => (
                <NotificationItem key={n.id} notification={n} />
              ))}
            </div>
          </section>

          <section className="bg-gradient-to-br from-gray-900 to-blue-900 rounded-3xl p-8 text-white relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -mr-16 -mt-16 transition-transform group-hover:scale-150 duration-700"></div>
            <h3 className="text-lg font-bold mb-2">Need Help?</h3>
            <p className="text-sm text-gray-400 mb-6">Check our student guide for clearance instructions.</p>
            <button className="w-full py-3 bg-white/10 hover:bg-white/20 border border-white/10 rounded-xl text-sm font-bold transition-all">
              Open Guide
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
