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
    label: 'Approved'
  },
  HOLD: { 
    color: 'text-amber-600', 
    bg: 'bg-amber-50', 
    border: 'border-amber-100',
    icon: <Clock size={16} />,
    label: 'On Hold'
  },
  REJECTED: { 
    color: 'text-rose-600', 
    bg: 'bg-rose-50', 
    border: 'border-rose-100',
    icon: <AlertCircle size={16} />,
    label: 'Rejected'
  },
  PENDING: { 
    color: 'text-slate-400', 
    bg: 'bg-slate-50', 
    border: 'border-slate-100',
    icon: <Clock size={16} />,
    label: 'Pending'
  },
  SKIPPED: { 
    color: 'text-slate-400', 
    bg: 'bg-slate-50', 
    border: 'border-slate-100',
    icon: <ArrowRight size={16} />,
    label: 'Skipped'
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
  const isCleared = clearance?.status === 'CLEARED'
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
              isCleared ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-[#0033A0]/5 text-[#0033A0] border-[#0033A0]/10'
            }`}>
              {clearance?.status?.replace('_', ' ') || 'IN PROGRESS'}
            </span>
          </div>
          
          <p className="text-slate-500 max-w-xl text-lg font-medium leading-relaxed">
            {isCleared 
              ? "Congratulations! You have successfully completed the graduation clearance process from all university departments." 
              : `You have completed ${clearance?.clearedCount || 0} of ${clearance?.totalCount || 0} required office clearances. Complete the remaining tasks to finalize your graduation.`}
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
            <span className="text-[10px] font-bold text-slate-500 uppercase">Approved</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 bg-amber-500 rounded-full"></div>
            <span className="text-[10px] font-bold text-slate-500 uppercase">On Hold</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 bg-slate-200 rounded-full"></div>
            <span className="text-[10px] font-bold text-slate-500 uppercase">Pending</span>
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
            className="h-full bg-gradient-to-r from-[#0033A0] via-emerald-500 to-slate-200 opacity-20"
          />
        </div>
        
        {approvals.map((approval, index) => {
          const config = STATUS_CONFIG[approval.status] || STATUS_CONFIG.PENDING
          const isLast = index === approvals.length - 1
          const name = approval.departmentName || approval.department_code || ''

          return (
            <div key={approval.id} className="flex flex-col items-center gap-4 relative z-10 group">
              <motion.div 
                whileHover={{ scale: 1.1 }}
                className={`w-12 h-12 rounded-2xl flex items-center justify-center border-2 shadow-sm transition-all duration-500 ${
                  approval.status === 'APPROVED' 
                    ? 'bg-emerald-500 border-emerald-500 text-white' 
                    : approval.status === 'HOLD'
                    ? 'bg-amber-500 border-amber-500 text-white'
                    : 'bg-white border-slate-200 text-slate-300'
                }`}
              >
                {approval.status === 'APPROVED' ? <CheckCircle2 size={24} /> : DEPT_ICONS[approval.department_code] || <Building2 size={24} />}
              </motion.div>
              <div className="text-center">
                <p className={`text-[10px] font-black uppercase tracking-widest leading-tight mb-1 ${
                  approval.status === 'APPROVED' ? 'text-emerald-600' : 'text-slate-600'
                }`}>
                  {name}
                </p>
                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${config.bg} ${config.color} border ${config.border}`}>
                  {config.label}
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
            approval.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-400'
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
        <div className="bg-slate-50/50 rounded-2xl p-4 border border-slate-50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">Office Representative</span>
            <span className="text-[10px] font-bold text-slate-600">{approval.actedAt ? new Date(approval.actedAt).toLocaleDateString() : 'N/A'}</span>
          </div>
          <p className="text-xs font-bold text-slate-700">{approval.approver_name || 'University Officer'}</p>
        </div>

        {approval.comment && (
          <div className={`p-4 rounded-2xl border ${config.bg} ${config.border}`}>
            <div className="flex items-start gap-2">
              <Info size={14} className={config.color} />
              <p className="text-[11px] font-medium leading-relaxed text-slate-600 italic">"{approval.comment}"</p>
            </div>
          </div>
        )}

        {approval.status === 'HOLD' && (
          <div className="pt-2">
            <button className="w-full flex items-center justify-center gap-2 py-3 bg-amber-500 text-white rounded-xl text-[11px] font-black uppercase tracking-widest shadow-lg shadow-amber-500/20 hover:bg-amber-600 transition-all">
              RESOLVE ISSUE <ArrowRight size={14} />
            </button>
          </div>
        )}
      </div>
      
      <div className="mt-6 pt-6 border-t border-slate-50 flex items-center justify-between">
        <div className="flex -space-x-2">
          {[1, 2, 3].map(i => (
            <div key={i} className="w-6 h-6 rounded-full border-2 border-white bg-slate-100 flex items-center justify-center">
              <User size={10} className="text-slate-400" />
            </div>
          ))}
        </div>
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
  const actions = approvals.filter(a => a.status === 'HOLD' || a.status === 'REJECTED')
  
  if (actions.length === 0) return null

  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
      <div className="bg-rose-500 p-6 flex items-center justify-between">
        <div className="flex items-center gap-3 text-white">
          <AlertTriangle size={24} />
          <div>
            <h3 className="font-black text-sm uppercase tracking-widest">Action Required</h3>
            <p className="text-xs opacity-80 font-bold">{actions.length} unresolved issues found</p>
          </div>
        </div>
      </div>
      
      <div className="divide-y divide-slate-50">
        {actions.map(action => (
          <div key={action.id} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 hover:bg-slate-50 transition-colors">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-100 shadow-sm flex items-center justify-center text-2xl shrink-0">
                {DEPT_ICONS[action.department_code] || <Building2 size={24} />}
              </div>
              <div>
                <h4 className="font-black text-slate-800 text-sm uppercase tracking-tight mb-1">{action.departmentName || action.department_code}</h4>
                <p className="text-xs font-medium text-slate-500 max-w-md">{action.comment || 'Please contact the office to resolve the pending issue.'}</p>
                <div className="flex items-center gap-4 mt-3">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-600 text-[10px] font-black uppercase tracking-widest border border-rose-100">
                    <AlertCircle size={12} /> CRITICAL
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Deadline: 14 Days</span>
                </div>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <button className="px-5 py-2.5 rounded-xl text-[11px] font-black text-slate-600 border border-slate-200 hover:bg-slate-100 transition-all uppercase tracking-widest">
                View Details
              </button>
              <button className="px-5 py-2.5 rounded-xl bg-[#0033A0] text-white text-[11px] font-black hover:bg-[#002080] shadow-lg shadow-[#0033A0]/20 transition-all uppercase tracking-widest">
                Resolve Now
              </button>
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
  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-6 space-y-8">
      <div className="text-center space-y-4">
        <div className="relative inline-block">
          <div className="w-24 h-24 rounded-3xl bg-slate-100 border-4 border-white shadow-xl overflow-hidden mx-auto">
            {user?.photo ? (
              <img src={user.photo} alt={user.name} className="w-full h-full object-cover" />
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
  const [initiating, setInitiating] = useState(false)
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
      console.error(err)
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

    socket.on('verification:status-changed', () => fetchData())
    socket.on('verification:completed', () => fetchData())

    return () => {
      socket.emit('clearance:unsubscribe', { studentId: user.studentId })
      socket.off('verification:status-changed')
      socket.off('verification:completed')
    }
  }, [socket, user?.studentId, fetchData])

  const handleInitiate = async () => {
    try {
      setInitiating(true)
      setError('')
      await API.post('/clearance/initiate')
      fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to initiate clearance.')
    } finally {
      setInitiating(false)
    }
  }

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

  if (!clearance) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8">
        <div className="w-32 h-32 bg-[#0033A0]/5 rounded-[2.5rem] flex items-center justify-center mb-8 relative">
          <div className="absolute inset-0 bg-[#0033A0]/10 rounded-[2.5rem] animate-ping opacity-20"></div>
          <GraduationCap className="text-[#0033A0]" size={60} />
        </div>
        <h2 className="text-3xl font-black text-slate-800 mb-4 text-center">Start Your Clearance Journey</h2>
        <p className="text-slate-500 text-lg font-medium max-w-md mx-auto mb-10 text-center leading-relaxed">
          You haven't initiated your graduation clearance process yet. Start now to track approvals from all university departments.
        </p>
        
        {error && (
          <div className="mb-8 p-4 bg-rose-50 border border-rose-100 rounded-2xl text-rose-600 text-sm font-bold flex items-center gap-3">
            <AlertCircle size={18} /> {error}
          </div>
        )}

        <button 
          onClick={handleInitiate}
          disabled={initiating}
          className="group relative flex items-center gap-4 px-10 py-5 bg-[#0033A0] text-white rounded-[1.5rem] font-black shadow-2xl shadow-blue-900/30 hover:bg-[#002080] hover:-translate-y-1 transition-all uppercase tracking-widest overflow-hidden"
        >
          <div className="absolute inset-0 bg-white/10 translate-x-full group-hover:translate-x-0 transition-transform duration-500"></div>
          {initiating ? 'Initializing Workflow...' : 'Initiate Clearance Request'}
          <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
        </button>
      </div>
    )
  }

  const isCleared = clearance.status === 'CLEARED'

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
                <OfficeCard key={approval.id} approval={approval} />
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
