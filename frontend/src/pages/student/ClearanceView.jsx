import { useState, useEffect, useCallback, useMemo } from 'react'
import { 
  GraduationCap, 
  History, 
  ArrowRight, 
  Download, 
  Info, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  ShieldCheck, 
  Bell, 
  Calendar, 
  FileText, 
  User, 
  Building2,
  ChevronRight,
  ExternalLink,
  QrCode,
  Mail,
  AlertTriangle,
  ArrowUpRight
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import API from '../../api/axios'
import { buildPhotoUrl } from '../../utils/photoUrl'
import { useAuth } from '../../context/AuthContext'
import { useSocket } from '../../context/SocketContext'

// --- Constants & Config ---
const PRIMARY_BLUE = '#0033A0'
const GOLD_ACCENT = '#F4B400'

const DEPT_ICONS = {
  REGISTRAR: <GraduationCap size={20} />, 
  LIBRARY: <FileText size={20} />, 
  FINANCE: <Building2 size={20} />,
  DORMITORY: <Building2 size={20} />, 
  STUDENT_AFFAIRS: <User size={20} />, 
  LAPTOP_SECURITY: <ShieldCheck size={20} />,
}

const STATUS_CONFIG = {
  APPROVED: { 
    color: 'text-emerald-600', 
    bg: 'bg-emerald-50', 
    border: 'border-emerald-100',
    icon: <CheckCircle2 size={16} />,
    label: 'Cleared'
  },
  HOLD: { 
    color: 'text-rose-600', 
    bg: 'bg-rose-50', 
    border: 'border-rose-100',
    icon: <AlertTriangle size={16} />,
    label: 'Hold Detected'
  },
  PENDING: { 
    color: 'text-slate-400', 
    bg: 'bg-slate-50', 
    border: 'border-slate-100',
    icon: <Clock size={16} />,
    label: 'Healthy'
  }
}

// --- Sub-components ---

/**
 * Progress Ring Component
 */
const ProgressRing = ({ percentage, size = 120, strokeWidth = 10 }) => {
  const radius = (size - strokeWidth) / 2
  const circumference = radius * 2 * Math.PI
  const offset = circumference - (percentage / 100) * circumference

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg className="transform -rotate-90" width={size} height={size}>
        <circle
          className="text-slate-100"
          strokeWidth={strokeWidth}
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
        <motion.circle
          className="text-[#0033A0]"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1.5, ease: "easeOut" }}
          strokeLinecap="round"
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-2xl font-black text-slate-800">{percentage}%</span>
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Complete</span>
      </div>
    </div>
  )
}

/**
 * Clearance Hero Section
 */
const ClearanceHero = ({ clearance, onDownload }) => {
  const isCleared = clearance?.isFullyCleared
  const progress = clearance?.progressPercentage || 0
  
  return (
    <div className="relative overflow-hidden bg-white rounded-[2rem] border border-slate-100 shadow-xl shadow-slate-200/50 p-8 md:p-10">
      {/* Decorative background element */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-[#0033A0]/5 rounded-full -mr-20 -mt-20 blur-3xl"></div>
      
      <div className="relative flex flex-col md:flex-row items-center gap-10">
        <ProgressRing percentage={progress} size={160} strokeWidth={12} />
        
        <div className="flex-1 space-y-4 text-center md:text-left">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
            <h1 className="text-3xl font-black text-slate-800 tracking-tight">Academic Clearance</h1>
            <span className={`px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-widest border ${
              isCleared ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-rose-50 text-rose-600 border-rose-100'
            }`}>
              {isCleared ? '🟢 FULLY CLEARED' : '🔴 CLEARANCE HOLDS DETECTED'}
            </span>
          </div>
          
          <p className="text-slate-500 max-w-xl text-lg font-medium leading-relaxed">
            {isCleared 
              ? "Student has no pending obligations." 
              : "Student has unresolved obligations and cannot receive final clearance."}
          </p>
          
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 pt-2">
            <div className="flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-2xl border border-slate-100">
              <Calendar size={16} className="text-slate-400" />
              <span className="text-sm font-bold text-slate-600">{clearance?.academicYear} · Semester {clearance?.semester}</span>
            </div>
            <div className="flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-2xl border border-slate-100">
              <GraduationCap size={16} className="text-slate-400" />
              <span className="text-sm font-bold text-slate-600">{clearance?.requestType}</span>
            </div>
          </div>
        </div>

        {isCleared && (
          <motion.button 
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={onDownload}
            className="flex items-center gap-3 px-8 py-4 bg-[#0033A0] text-white rounded-2xl font-black shadow-lg shadow-[#0033A0]/30 hover:bg-[#002080] transition-all"
          >
            <Download size={20} />
            DOWNLOAD CERTIFICATE
          </motion.button>
        )}
      </div>
    </div>
  )
}

/**
 * Workflow Visualization / Stepper
 */
const ClearanceWorkflow = ({ approvals }) => {
  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-8 overflow-x-auto">
      <div className="flex items-center justify-between mb-10">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-3">
          <div className="w-1.5 h-1.5 bg-[#F4B400] rounded-full animate-pulse"></div>
          Clearance Roadmap
        </h3>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full"></div>
            <span className="text-[10px] font-bold text-slate-500 uppercase">Cleared</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 bg-rose-500 rounded-full"></div>
            <span className="text-[10px] font-bold text-slate-500 uppercase">Hold Detected</span>
          </div>
        </div>
      </div>
      
      <div className="flex items-start justify-between min-w-[900px] relative px-4">
        {/* Animated Connectors */}
        <div className="absolute top-[22px] left-12 right-12 h-1 bg-slate-50 -z-0 rounded-full overflow-hidden">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: '100%' }}
            transition={{ duration: 2, ease: "easeInOut" }}
            className="h-full bg-emerald-500/20"
          />
        </div>
        
        {approvals.map((approval, index) => {
          const isCleared = approval.status === 'APPROVED'
          const isHold = approval.status === 'HOLD'
          const config = STATUS_CONFIG[approval.status] || STATUS_CONFIG.PENDING
          const name = approval.departmentName || approval.department_code || ''

          return (
            <div key={approval.id} className="flex flex-col items-center gap-4 relative z-10 group">
              <motion.div 
                whileHover={{ scale: 1.1 }}
                className={`w-12 h-12 rounded-2xl flex items-center justify-center border-2 shadow-sm transition-all duration-500 ${
                  isCleared 
                    ? 'bg-emerald-500 border-emerald-500 text-white' 
                    : isHold
                    ? 'bg-rose-500 border-rose-500 text-white'
                    : 'bg-white border-slate-200 text-slate-300'
                }`}
              >
                {isCleared ? <CheckCircle2 size={24} /> : <AlertTriangle size={24} />}
              </motion.div>
              <div className="text-center">
                <p className={`text-[10px] font-black uppercase tracking-widest leading-tight mb-1 ${
                  isCleared ? 'text-emerald-600' : 'text-rose-600'
                }`}>
                  {name}
                </p>
                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${config.bg} ${config.color} border ${config.border}`}>
                  {isCleared ? '🟢 CLEARED' : '🔴 HOLD'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Office Card Component
 */
const OfficeCard = ({ approval }) => {
  const config = STATUS_CONFIG[approval.status] || STATUS_CONFIG.PENDING
  const code = approval.department_code
  const name = approval.departmentName || approval.department_name || code
  const isHold = approval.status === 'HOLD'
  
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -5 }}
      className={`group relative bg-white p-6 rounded-[2rem] border transition-all duration-300 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 ${config.border}`}
    >
      <div className="flex items-start justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl shadow-sm transition-all duration-500 group-hover:scale-110 ${
            approval.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
          }`}>
            {DEPT_ICONS[code] || <Building2 size={28} />}
          </div>
          <div>
            <h4 className="font-black text-slate-800 text-sm leading-tight tracking-tight">{name}</h4>
            <div className={`flex items-center gap-1.5 mt-1.5 ${config.color}`}>
              {config.icon}
              <span className="text-[10px] font-black uppercase tracking-widest">{config.label}</span>
            </div>
          </div>
        </div>
        
        {approval.status === 'APPROVED' && (
          <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-500">
            <CheckCircle2 size={16} />
          </div>
        )}
      </div>

      <div className="space-y-4">
        {isHold ? (
          <div className="space-y-3">
            {(approval.holds || []).map(hold => (
              <div key={hold.id} className="p-4 rounded-2xl bg-rose-50 border border-rose-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-rose-600 uppercase tracking-widest">{hold.holdType.replace(/_/g, ' ')}</span>
                  <span className="text-[10px] font-bold text-rose-400">{new Date(hold.createdAt).toLocaleDateString()}</span>
                </div>
                <p className="text-xs font-medium text-slate-700 leading-relaxed">"{hold.reason}"</p>
                <div className="flex items-center gap-2 pt-1">
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[9px] font-black uppercase tracking-widest">
                    {hold.severity} SEVERITY
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-slate-50/50 rounded-2xl p-4 border border-slate-50">
            <p className="text-[11px] font-medium leading-relaxed text-slate-500">
              No pending obligations for this office. Everything is healthy.
            </p>
          </div>
        )}
      </div>
      
      <div className="mt-6 pt-6 border-t border-slate-50 flex items-center justify-between">
        <button className="text-[10px] font-black text-[#0033A0] hover:underline uppercase tracking-widest">
          Contact Office
        </button>
      </div>
    </motion.div>
  )
}

/**
 * Required Actions Panel
 */
const RequiredActionsPanel = ({ approvals }) => {
  const actions = approvals.filter(a => a.status === 'HOLD')
  
  if (actions.length === 0) return null

  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
      <div className="bg-rose-500 p-6 flex items-center justify-between">
        <div className="flex items-center gap-3 text-white">
          <AlertTriangle size={24} />
          <div>
            <h3 className="font-black text-sm uppercase tracking-widest">Action Required</h3>
            <p className="text-xs opacity-80 font-bold">{actions.length} offices have placed holds</p>
          </div>
        </div>
      </div>
      
      <div className="divide-y divide-slate-50">
        {actions.map(action => (
          <div key={action.departmentId} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 hover:bg-slate-50 transition-colors">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-100 shadow-sm flex items-center justify-center text-2xl shrink-0">
                {DEPT_ICONS[action.departmentCode] || <Building2 size={24} />}
              </div>
              <div>
                <h4 className="font-black text-slate-800 text-sm uppercase tracking-tight mb-1">{action.departmentName}</h4>
                <div className="space-y-2">
                  {(action.holds || []).map(hold => (
                    <div key={hold.id}>
                      <p className="text-xs font-medium text-slate-500 max-w-md">{hold.reason}</p>
                      <div className="flex items-center gap-4 mt-2">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${
                          hold.severity === 'CRITICAL' ? 'bg-rose-50 text-rose-600 border-rose-100' : 'bg-amber-50 text-amber-600 border-amber-100'
                        }`}>
                          <AlertCircle size={12} /> {hold.severity}
                        </span>
                        {hold.expectedResolutionDate && (
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Expected Resolution: {new Date(hold.expectedResolutionDate).toLocaleDateString()}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Activity Timeline
 */
const ActivityTimeline = ({ history }) => {
  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-8">
      <div className="flex items-center justify-between mb-8">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-3">
          <History size={16} className="text-[#F4B400]" />
          Clearance History
        </h3>
        <button className="text-[10px] font-black text-[#0033A0] uppercase tracking-widest hover:underline">
          View All logs
        </button>
      </div>
      
      <div className="space-y-8 relative">
        {/* Timeline line */}
        <div className="absolute top-0 bottom-0 left-[15px] w-0.5 bg-slate-50"></div>
        
        {history.length > 0 ? history.map((item, idx) => (
          <div key={item.id} className="relative pl-10">
            <div className={`absolute left-0 w-8 h-8 rounded-full border-4 border-white shadow-sm flex items-center justify-center z-10 ${
              item.status === 'CLEARED' ? 'bg-emerald-500 text-white' : 'bg-[#0033A0] text-white'
            }`}>
              {item.status === 'CLEARED' ? <CheckCircle2 size={12} /> : <FileText size={12} />}
            </div>
            
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h4 className="font-black text-slate-800 text-sm uppercase tracking-tight">{item.requestType} Clearance</h4>
                <p className="text-[11px] font-bold text-slate-400 mt-1 uppercase tracking-widest">
                  Academic Year: {item.academicYear} · {item.semester === 1 ? 'First' : 'Second'} Semester
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-slate-600">{new Date(item.requestedAt).toLocaleDateString()}</p>
                <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest ${
                  item.status === 'CLEARED' ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-500'
                }`}>
                  {item.status}
                </span>
              </div>
            </div>
          </div>
        )) : (
          <div className="text-center py-10">
            <p className="text-sm font-bold text-slate-400">No past activity found</p>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Student Profile Card (Sidebar)
 */
const StudentProfileCard = ({ user, clearance }) => {
  const photo = user?.photo || clearance?.photo

  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-6 space-y-8">
      <div className="text-center space-y-4">
        <div className="relative inline-block">
          <div className="w-24 h-24 rounded-3xl bg-slate-100 border-4 border-white shadow-xl overflow-hidden mx-auto">
            {photo ? (
              <img src={buildPhotoUrl(photo)} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0033A0] to-[#002080] text-white text-3xl font-black">
                {user?.name?.charAt(0)}
              </div>
            )}
          </div>
          <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-emerald-500 border-4 border-white flex items-center justify-center text-white shadow-lg">
            <CheckCircle2 size={14} />
          </div>
        </div>
        
        <div>
          <h3 className="text-xl font-black text-slate-800 tracking-tight">{user?.name}</h3>
          <p className="text-xs font-bold text-slate-400 uppercase tracking-[0.15em] mt-1">{user?.studentId}</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-50">
          <div className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#0033A0]">
            <Building2 size={20} />
          </div>
          <div>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">Department</span>
            <p className="text-xs font-black text-slate-700 uppercase tracking-tight">{user?.department || 'N/A'}</p>
          </div>
        </div>

        <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-50">
          <div className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#F4B400]">
            <Calendar size={20} />
          </div>
          <div>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">Batch / Class</span>
            <p className="text-xs font-black text-slate-700 uppercase tracking-tight">2021 · Section B</p>
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-slate-50">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Security Status</h4>
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 text-[9px] font-black uppercase tracking-widest border border-emerald-100">
            Verified
          </span>
        </div>
        
        <div className={`p-4 rounded-2xl border ${clearance?.blocked ? 'bg-rose-50 border-rose-100 text-rose-600' : 'bg-slate-50 border-slate-50 text-slate-600'}`}>
          <div className="flex items-start gap-3">
            <ShieldCheck size={18} className={clearance?.blocked ? 'text-rose-500' : 'text-slate-400'} />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-tight">Laptop Security</p>
              <p className="text-[10px] font-medium mt-1 opacity-80">
                {clearance?.blocked ? 'Clearance blocked by security issue' : 'All registered devices are secured'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Notifications Center Component
 */
const NotificationCenter = () => {
  const notifications = [
    { id: 1, type: 'APPROVAL', title: 'Library Approved', time: '2 hours ago', icon: <FileText size={14} />, color: 'bg-emerald-500' },
    { id: 2, type: 'ALERT', title: 'Finance: HOLD placed', time: 'Yesterday', icon: <AlertCircle size={14} />, color: 'bg-amber-500' },
    { id: 3, type: 'SYSTEM', title: 'Registrar Update', time: '2 days ago', icon: <Info size={14} />, color: 'bg-[#0033A0]' },
  ]

  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-6">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-3">
          <Bell size={16} className="text-[#0033A0]" />
          Recent Updates
        </h3>
        <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">3</span>
      </div>
      
      <div className="space-y-4">
        {notifications.map(notif => (
          <div key={notif.id} className="flex items-start gap-3 p-3 rounded-2xl hover:bg-slate-50 transition-colors cursor-pointer group">
            <div className={`w-8 h-8 rounded-xl ${notif.color} text-white flex items-center justify-center shrink-0`}>
              {notif.icon}
            </div>
            <div className="flex-1">
              <h4 className="text-xs font-bold text-slate-800 group-hover:text-[#0033A0] transition-colors">{notif.title}</h4>
              <p className="text-[10px] text-slate-400 mt-1 font-bold uppercase tracking-tighter">{notif.time}</p>
            </div>
            <ChevronRight size={14} className="text-slate-300 mt-1 group-hover:translate-x-1 transition-transform" />
          </div>
        ))}
      </div>
      
      <button className="w-full mt-6 py-3 border border-slate-100 rounded-2xl text-[10px] font-black text-slate-500 uppercase tracking-widest hover:bg-slate-50 transition-colors">
        View All Notifications
      </button>
    </div>
  )
}

/**
 * Final Clearance Success Section
 */
const FinalClearanceSuccess = ({ onDownload }) => {
  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-gradient-to-br from-[#0033A0] to-[#002080] rounded-[3rem] p-10 text-white relative overflow-hidden shadow-2xl shadow-blue-900/40"
    >
      {/* Decorative patterns */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-white/10 rounded-full -mr-32 -mt-32 blur-3xl"></div>
      <div className="absolute bottom-0 left-0 w-64 h-64 bg-yellow-400/10 rounded-full -ml-20 -mb-20 blur-3xl"></div>
      
      <div className="relative flex flex-col md:flex-row items-center gap-12">
        <div className="bg-white p-6 rounded-[2.5rem] shadow-2xl shrink-0">
          <QrCode size={120} className="text-slate-800" />
          <div className="mt-4 text-center">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Verify Status</p>
            <span className="text-[11px] font-black text-[#0033A0]">CERT-AASTU-2026</span>
          </div>
        </div>
        
        <div className="flex-1 space-y-6 text-center md:text-left">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-emerald-500/20 text-emerald-300 rounded-full text-[11px] font-black uppercase tracking-[0.2em] border border-emerald-500/30">
              <CheckCircle2 size={14} /> Final Clearance Approved
            </div>
            <h2 className="text-4xl md:text-5xl font-black tracking-tight leading-tight">Your Graduation Journey is Complete</h2>
          </div>
          
          <p className="text-blue-100 text-lg font-medium max-w-xl">
            You are officially cleared from Addis Ababa Science and Technology University. You can now download your official clearance certificate.
          </p>
          
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 pt-4">
            <button 
              onClick={onDownload}
              className="px-8 py-4 bg-white text-[#0033A0] rounded-2xl font-black text-sm shadow-xl hover:shadow-white/20 hover:-translate-y-1 transition-all uppercase tracking-widest"
            >
              Download PDF Certificate
            </button>
            <button className="px-8 py-4 bg-white/10 border border-white/20 backdrop-blur-md text-white rounded-2xl font-black text-sm hover:bg-white/20 transition-all uppercase tracking-widest">
              View Certificate
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

// --- Main Component ---

export default function ClearanceView() {
  const { user } = useAuth()
  const { socket } = useSocket()
  const [clearance, setClearance] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      const res = await API.get(`/clearance/status/${user?.studentId}`)
      if (res.data) {
        setClearance(res.data.request ?? res.data)
        setHistory(res.data.history ?? [])
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load clearance status.')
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

    return () => {
      socket.emit('clearance:unsubscribe', { studentId: user.studentId })
      socket.off('clearance-update')
      socket.off('verification:status-changed')
      socket.off('verification:completed')
    }
  }, [socket, user?.studentId, fetchData])

  const handleDownloadCertificate = async () => {
    if (!clearance?.id) return
    try {
      const res = await API.get(`/clearance/certificate/${clearance.id}`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `clearance_${user.studentId}.pdf`)
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch (err) {
      alert('Failed to download certificate. It might not be ready yet.')
    }
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-8">
        <div className="h-64 bg-slate-100 rounded-[2rem]"></div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <div className="h-40 bg-slate-100 rounded-[2rem]"></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[1, 2, 3, 4].map(i => <div key={i} className="h-64 bg-slate-100 rounded-[2rem]"></div>)}
            </div>
          </div>
          <div className="space-y-8">
            <div className="h-96 bg-slate-100 rounded-[2rem]"></div>
            <div className="h-64 bg-slate-100 rounded-[2rem]"></div>
          </div>
        </div>
      </div>
    )
  }

  if (error && !clearance) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center p-8">
        <AlertCircle className="text-rose-500 mb-4" size={48} />
        <p className="text-slate-600 font-semibold">{error}</p>
      </div>
    )
  }

  const isCleared = clearance?.isFullyCleared ?? clearance?.status === 'FULLY_CLEARED'

  return (
    <div className="space-y-8 pb-20 max-w-[1600px] mx-auto">
      {/* Header Info */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[10px] font-black text-[#0033A0] uppercase tracking-[0.2em]">
            <span className="w-1.5 h-1.5 bg-[#F4B400] rounded-full"></span>
            University Workspace
          </div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight">Clearance Dashboard</h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="px-4 py-2 bg-white rounded-2xl border border-slate-100 shadow-sm flex items-center gap-3">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
            <span className="text-[11px] font-black text-slate-600 uppercase tracking-widest">Live System Status</span>
          </div>
          <button className="p-3 bg-white rounded-2xl border border-slate-100 shadow-sm text-slate-400 hover:text-[#0033A0] transition-colors">
            <Mail size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
        {/* Main Workspace Column */}
        <div className="xl:col-span-3 space-y-8">
          {isCleared ? (
            <FinalClearanceSuccess onDownload={handleDownloadCertificate} />
          ) : (
            <ClearanceHero 
              clearance={clearance} 
              onDownload={handleDownloadCertificate} 
            />
          )}

          <RequiredActionsPanel approvals={clearance?.approvals || []} />

          <ClearanceWorkflow approvals={clearance?.approvals || []} />

          <div className="space-y-6">
            <div className="flex items-center justify-between px-2">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-3">
                <Building2 size={16} className="text-[#0033A0]" />
                Department Clearances
              </h3>
              <div className="flex items-center gap-4">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Filter: All Offices</span>
                <ChevronRight size={14} className="text-slate-300 rotate-90" />
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {(clearance?.approvals || []).map(approval => (
                <OfficeCard key={approval.departmentId || approval.departmentCode} approval={approval} />
              ))}
            </div>
          </div>

          <ActivityTimeline history={history} />
        </div>

        {/* Sidebar Column */}
        <div className="xl:col-span-1 space-y-8">
          <StudentProfileCard user={user} clearance={clearance} />
          <NotificationCenter />
          
          {/* Helper Card */}
          <div className="bg-gradient-to-br from-[#F4B400] to-[#E6A800] rounded-[2rem] p-6 text-white shadow-xl shadow-amber-500/20">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center mb-4">
              <Info size={24} />
            </div>
            <h4 className="font-black text-sm uppercase tracking-tight mb-2">Need Assistance?</h4>
            <p className="text-[11px] font-bold opacity-90 leading-relaxed mb-4">
              If you have any questions about the clearance process, please contact the Registrar's office or visit the help desk.
            </p>
            <button className="w-full py-3 bg-white text-[#F4B400] rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-white/90 transition-all">
              Contact Support
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
