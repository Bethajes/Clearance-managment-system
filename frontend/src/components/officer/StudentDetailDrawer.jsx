import { useEffect, useState } from 'react';
import {
  X, ShieldCheck, History, AlertCircle, CheckCircle2, Loader2,
  Mail, Phone, Laptop, BookOpen, Clock, GraduationCap, User,
} from 'lucide-react';
import API from '../../api/axios';
import { buildPhotoUrl } from '../../utils/photoUrl';
import SmartActionPanel from './SmartActionPanel';
import {
  HOLD_TYPE_LABELS, deriveClearanceStatus, parseStudentYear, parseStudentProgram,
  STATUS_STYLES, DEPT_CLEARANCE_LABELS,
} from './studentUtils';

const SEVERITY_COLORS = {
  LOW: 'bg-blue-50 text-blue-600 border-blue-100',
  MEDIUM: 'bg-amber-50 text-amber-600 border-amber-100',
  HIGH: 'bg-orange-50 text-orange-600 border-orange-100',
  CRITICAL: 'bg-rose-50 text-rose-600 border-rose-100',
};

const Section = ({ title, icon: Icon, children }) => (
  <section>
    <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 mb-4">
      <Icon className="w-4 h-4" /> {title}
    </h3>
    {children}
  </section>
);

const InfoRow = ({ label, value }) => (
  <div className="flex justify-between items-start gap-4 py-2 border-b border-slate-50 last:border-0">
    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">{label}</span>
    <span className="text-sm font-semibold text-slate-700 text-right">{value || '—'}</span>
  </div>
);

const StudentDetailDrawer = ({ isOpen, onClose, student, onAction, departmentId }) => {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadDetail = () => {
    if (!student?.studentId) return;
    setLoading(true);
    setError('');
    API.get(`/holds/student/${encodeURIComponent(student.studentId)}`)
      .then((res) => setDetail(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load student.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!isOpen || !student?.studentId) { setDetail(null); return; }
    loadDetail();
  }, [isOpen, student?.studentId]);

  if (!student) return null;

  const activeHolds = detail?.activeHolds ?? [];
  const deptActiveHolds = activeHolds.filter(
    (h) => !departmentId || h.departmentId === departmentId
  );
  const hasPendingDept = deptActiveHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL');
  const hasUnresolvedDept = deptActiveHolds.some(
    (h) => h.resolutionStatus !== 'PENDING_APPROVAL'
  );
  const status = deriveClearanceStatus(
    detail?.activeHoldsCount ?? 0, activeHolds, detail?.statusKey
  );
  const laptop = detail?.laptop;
  const admissionYear = parseStudentYear(detail?.studentId || student.studentId);

  return (
    <>
      {isOpen && <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[70]" onClick={onClose} />}

      <div className={`fixed right-0 top-0 h-full w-full max-w-2xl bg-[#F8FAFC] shadow-2xl z-[80] transform transition-transform duration-300 ease-in-out overflow-y-auto ${
        isOpen ? 'translate-x-0' : 'translate-x-full'
      }`}>
        {/* Header */}
        <div className="bg-[#0033A0] p-8 text-white relative overflow-hidden sticky top-0 z-10">
          <button type="button" onClick={onClose} className="absolute top-6 right-6 p-2 hover:bg-white/10 rounded-full z-10">
            <X className="w-5 h-5" />
          </button>
          <div className="relative flex flex-col items-center">
            {student.photo ? (
              <img src={buildPhotoUrl(student.photo)} alt={student.studentName}
                className="w-24 h-24 rounded-3xl object-cover border-2 border-white/20 mb-4 shadow-xl" />
            ) : (
              <div className="w-24 h-24 rounded-3xl bg-white/10 border border-white/20 flex items-center justify-center text-3xl font-black mb-4">
                {student.studentName?.charAt(0)}
              </div>
            )}
            <h2 className="text-xl font-bold">{student.studentName}</h2>
            <p className="text-blue-100/70 text-sm font-mono mt-1">{student.studentId}</p>
            <div className="mt-4">
              <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                status.key === 'CLEARED'
                  ? 'bg-emerald-500/20 text-emerald-100 border-emerald-400/30'
                  : status.key === 'RESOLVED_WAITING'
                    ? 'bg-blue-500/20 text-blue-100 border-blue-400/30'
                    : 'bg-red-500/20 text-red-100 border-red-400/30'
              }`}>
                {status.emoji} {status.label}
              </span>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-7 pb-28">
          {loading && (
            <div className="space-y-4 animate-pulse">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 bg-white rounded-2xl border border-slate-100" />
              ))}
            </div>
          )}
          {error && <div className="bg-red-50 border border-red-100 text-red-600 rounded-2xl px-4 py-3 text-sm">{error}</div>}

          {!loading && !error && detail && (
            <>
              {/* Section 1: Student Information */}
              <Section title="Student Information" icon={User}>
                <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm">
                  <InfoRow label="Full Name" value={detail.student?.name} />
                  <InfoRow label="Student ID" value={detail.studentId} />
                  <InfoRow label="Gender" value="—" />
                  <InfoRow label="Department" value={detail.student?.department} />
                  <InfoRow label="Program" value={parseStudentProgram(detail.student)} />
                  <InfoRow label="Year" value={admissionYear} />
                  <InfoRow label="Email" value={detail.student?.email} />
                  <InfoRow label="Phone Number" value="—" />
                </div>
              </Section>

              {/* Section 2: Academic Information */}
              <Section title="Academic Information" icon={GraduationCap}>
                <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm">
                  <InfoRow label="Graduation Status" value={detail.isFullyCleared ? 'Eligible' : 'Hold(s) Active'} />
                  <InfoRow label="Admission Year" value={admissionYear} />
                  <InfoRow label="Current Semester" value="Semester 2 · 2025/2026" />
                  <InfoRow label="Academic Advisor" value="—" />
                </div>
              </Section>

              {/* Section 3: Laptop Information */}
              <Section title="Laptop Information" icon={Laptop}>
                <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm">
                  {laptop ? (
                    <>
                      <InfoRow label="Laptop Registered" value="Yes" />
                      <InfoRow label="Brand" value={laptop.brand} />
                      <InfoRow label="Model" value={laptop.model} />
                      <InfoRow label="Serial Number" value={laptop.serialNumber} />
                      <InfoRow label="QR Status" value={laptop.verificationStatus || 'Registered'} />
                    </>
                  ) : (
                    <p className="text-sm text-slate-400 text-center py-2">No laptop registered</p>
                  )}
                </div>
              </Section>

              {/* Section 4: Clearance Overview */}
              <Section title="Clearance Overview" icon={ShieldCheck}>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(detail.departmentClearance || []).map((dept) => {
                    const cfg = DEPT_CLEARANCE_LABELS[dept.status] || DEPT_CLEARANCE_LABELS.CLEARED;
                    return (
                      <div key={dept.departmentId} className="bg-white rounded-xl border border-slate-100 p-3 text-center">
                        <p className="text-[10px] font-bold text-slate-400 uppercase truncate">{dept.departmentName}</p>
                        <p className="text-xs font-bold text-slate-700 mt-1">{cfg.emoji} {cfg.label}</p>
                      </div>
                    );
                  })}
                </div>
              </Section>

              {/* Smart Action Panel */}
              {activeHolds.length > 0 && (
                <SmartActionPanel holds={deptActiveHolds.length ? deptActiveHolds : activeHolds} />
              )}

              {/* Active Holds detail */}
              {activeHolds.length > 0 && (
                <Section title="Active Holds" icon={AlertCircle}>
                  <div className="space-y-3">
                    {activeHolds.map((hold) => (
                      <div key={hold.id} className={`bg-white p-4 rounded-2xl border shadow-sm ${
                        hold.resolutionStatus === 'PENDING_APPROVAL' ? 'border-blue-100' : 'border-red-100'
                      }`}>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <p className="text-sm font-bold text-slate-800">{hold.departmentName}</p>
                            <p className="text-[10px] font-bold text-slate-400 uppercase">
                              {HOLD_TYPE_LABELS[hold.holdType] || hold.holdType}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${SEVERITY_COLORS[hold.severity]}`}>
                              {hold.severity}
                            </span>
                            {hold.resolutionStatus === 'PENDING_APPROVAL' && (
                              <span className="text-[10px] font-bold text-blue-600">🔵 Awaiting Approval</span>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-600">{hold.reason}</p>
                        {hold.resolutionNote && hold.resolutionStatus === 'PENDING_APPROVAL' && (
                          <p className="text-xs text-blue-700 mt-2 bg-blue-50 rounded-lg p-2">
                            Resolution: {hold.resolutionNote}
                          </p>
                        )}
                        {hold.evidenceUrl && (
                          <a href={hold.evidenceUrl} target="_blank" rel="noreferrer"
                            className="text-[10px] text-[#0033A0] font-bold mt-2 inline-block hover:underline">
                            View Evidence →
                          </a>
                        )}
                        <p className="text-[10px] text-slate-400 mt-2">
                          Placed by {hold.placedByName || hold.officerName} · {new Date(hold.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {/* Section 5: Activity Timeline */}
              {detail.timeline?.length > 0 && (
                <Section title="Activity Timeline" icon={Clock}>
                  <div className="space-y-3">
                    {detail.timeline.slice(0, 12).map((entry, i) => (
                      <div key={entry.id || i} className="relative pl-5 border-l-2 border-slate-100">
                        <div className={`absolute -left-[5px] top-1 w-2 h-2 rounded-full ${
                          entry.type === 'RESOLUTION_SUBMITTED' ? 'bg-blue-500' :
                          entry.type === 'HOLD_REMOVED' ? 'bg-emerald-500' : 'bg-[#0033A0]'
                        }`} />
                        <p className="text-[10px] font-bold text-slate-400">
                          {new Date(entry.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </p>
                        <p className="text-xs font-bold text-slate-700">{entry.title}</p>
                        {entry.reason && <p className="text-[10px] text-slate-500">{entry.reason}</p>}
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {detail.notes?.length > 0 && (
                <Section title="Officer Notes" icon={Mail}>
                  <div className="space-y-2">
                    {detail.notes.map((n) => (
                      <div key={n.id} className="bg-white p-3 rounded-xl border border-slate-100">
                        <p className="text-xs text-slate-600">{n.note}</p>
                        <p className="text-[10px] text-slate-400 mt-1">
                          {n.authorName} · {n.officeName} · {new Date(n.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </Section>
              )}
            </>
          )}
        </div>

        {/* Sticky footer actions */}
        {!loading && detail && (
          <div className="fixed bottom-0 right-0 w-full max-w-2xl bg-white/95 backdrop-blur border-t border-slate-100 p-4 z-20">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onAction?.('hold', student)}
                className="flex-1 min-w-[120px] py-3 bg-red-600 text-white rounded-2xl text-xs font-bold hover:bg-red-700">
                🔴 Place Hold
              </button>
              {hasUnresolvedDept && (
                <>
                  <button type="button" onClick={() => onAction?.('editHold', { ...student, holds: deptActiveHolds })}
                    className="flex-1 min-w-[120px] py-3 bg-amber-500 text-white rounded-2xl text-xs font-bold hover:bg-amber-600">
                    📝 Edit Hold
                  </button>
                  <button type="button" onClick={() => onAction?.('markResolved', { ...student, holds: deptActiveHolds })}
                    className="flex-1 min-w-[120px] py-3 bg-blue-600 text-white rounded-2xl text-xs font-bold hover:bg-blue-700">
                    🔵 Mark Resolved
                  </button>
                </>
              )}
              {hasPendingDept && (
                <button type="button" onClick={() => onAction?.('approveResolution', { ...student, holds: deptActiveHolds })}
                  className="flex-1 min-w-[140px] py-3 bg-emerald-600 text-white rounded-2xl text-xs font-bold hover:bg-emerald-700">
                  ✅ Approve Resolution
                </button>
              )}
              {deptActiveHolds.length > 0 && (
                <button type="button" onClick={() => onAction?.('removeHold', { ...student, holds: deptActiveHolds })}
                  className="flex-1 min-w-[120px] py-3 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-2xl text-xs font-bold hover:bg-emerald-100">
                  🔓 Remove Hold
                </button>
              )}
              <button type="button" onClick={() => onAction?.('note', student)}
                className="flex-1 min-w-[100px] py-3 bg-slate-700 text-white rounded-2xl text-xs font-bold hover:bg-slate-800">
                💬 Add Note
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default StudentDetailDrawer;
