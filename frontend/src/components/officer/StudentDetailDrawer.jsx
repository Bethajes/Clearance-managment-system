import { 
  X, 
  User, 
  Mail, 
  Building2, 
  Calendar, 
  ShieldCheck, 
  History, 
  Laptop,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight
} from 'lucide-react';

const StudentDetailDrawer = ({ isOpen, onClose, student }) => {
  if (!student) return null;

  // Mock clearance status for other offices
  const otherOffices = [
    { name: 'Finance Office', status: 'APPROVED', date: '2026-05-20' },
    { name: 'Student Cafe', status: 'APPROVED', date: '2026-05-22' },
    { name: 'Dormitory Admin', status: 'HOLD', date: '2026-05-24', issue: 'Missing Pillow Case' },
    { name: 'Department Head', status: 'PENDING', date: '-' },
  ];

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[70] transition-opacity duration-300"
          onClick={onClose}
        />
      )}

      {/* Drawer */}
      <div className={`fixed right-0 top-0 h-full w-full max-w-md bg-[#F8FAFC] shadow-2xl z-[80] transform transition-transform duration-300 ease-in-out overflow-y-auto ${
        isOpen ? 'translate-x-0' : 'translate-x-full'
      }`}>
        {/* Header */}
        <div className="bg-[#0033A0] p-8 text-white relative overflow-hidden">
          <button 
            onClick={onClose}
            className="absolute top-6 right-6 p-2 hover:bg-white/10 rounded-full transition-colors z-10"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Decorative background circle */}
          <div className="absolute -top-10 -left-10 w-40 h-40 bg-white/5 rounded-full blur-3xl" />
          
          <div className="relative flex flex-col items-center">
            <div className="w-24 h-24 rounded-3xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-3xl font-black mb-4 shadow-xl">
              {student.studentName?.charAt(0)}
            </div>
            <h2 className="text-xl font-bold tracking-tight">{student.studentName}</h2>
            <p className="text-blue-100/70 text-sm font-mono mt-1">{student.studentId}</p>
            
            <div className="mt-6 flex gap-2">
              <span className="px-3 py-1 bg-white/10 backdrop-blur-sm rounded-full text-[10px] font-bold uppercase tracking-wider border border-white/10">
                Batch 2026
              </span>
              <span className="px-3 py-1 bg-[#F4B400] text-[#0033A0] rounded-full text-[10px] font-bold uppercase tracking-wider">
                Active Student
              </span>
            </div>
          </div>
        </div>

        <div className="p-8 space-y-8">
          {/* Quick Info Grid */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Department</p>
              <p className="text-sm font-bold text-slate-800 leading-tight">{student.department}</p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Email Address</p>
              <p className="text-sm font-bold text-slate-800 truncate">{student.email || 'n/a'}</p>
            </div>
          </div>

          {/* Clearance Progress */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" /> Global Clearance Status
              </h3>
              <span className="text-[10px] font-bold text-[#0033A0]">60% Complete</span>
            </div>
            
            <div className="space-y-3">
              {otherOffices.map((office, idx) => (
                <div key={idx} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between group hover:border-[#0033A0]/20 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      office.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-600' :
                      office.status === 'HOLD' ? 'bg-amber-50 text-amber-600' : 'bg-slate-50 text-slate-400'
                    }`}>
                      {office.status === 'APPROVED' ? <CheckCircle2 className="w-4 h-4" /> :
                       office.status === 'HOLD' ? <AlertCircle className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-800">{office.name}</p>
                      <p className="text-[10px] text-slate-500 font-medium">{office.date}</p>
                    </div>
                  </div>
                  <span className={`text-[10px] font-black uppercase tracking-tighter ${
                    office.status === 'APPROVED' ? 'text-emerald-600' :
                    office.status === 'HOLD' ? 'text-amber-600' : 'text-slate-400'
                  }`}>
                    {office.status}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Laptop & Security */}
          <section className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 mb-4">
              <Laptop className="w-4 h-4" /> Device Security
            </h3>
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-[#0033A0] shadow-sm">
                  <Laptop className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">MacBook Pro M2</p>
                  <p className="text-[10px] text-slate-500 font-mono">SN: 4920384029</p>
                </div>
              </div>
              <span className="bg-emerald-50 text-emerald-700 px-2 py-1 rounded-lg text-[10px] font-bold border border-emerald-100">SECURE</span>
            </div>
          </section>

          {/* Activity Timeline */}
          <section>
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 mb-6">
              <History className="w-4 h-4" /> Activity Feed
            </h3>
            <div className="space-y-6 relative before:absolute before:left-[19px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100">
              <div className="relative pl-12">
                <div className="absolute left-0 top-1 w-10 h-10 rounded-xl bg-white border border-slate-100 shadow-sm flex items-center justify-center z-10">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                </div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Today, 10:45 AM</p>
                <p className="text-sm font-bold text-slate-800 mt-1">HOLD Resolved by Library</p>
                <p className="text-xs text-slate-500 mt-1 italic">"Book 'Advanced Algorithms' returned in good condition."</p>
              </div>
              
              <div className="relative pl-12">
                <div className="absolute left-0 top-1 w-10 h-10 rounded-xl bg-white border border-slate-100 shadow-sm flex items-center justify-center z-10">
                  <AlertCircle className="w-5 h-5 text-amber-500" />
                </div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">May 24, 2026</p>
                <p className="text-sm font-bold text-slate-800 mt-1">HOLD Placed by Dormitory</p>
                <p className="text-xs text-slate-500 mt-1">Issue: Missing Pillow Case (Room 402B)</p>
              </div>
            </div>
          </section>

          {/* Action Footer */}
          <div className="pt-4 sticky bottom-0 bg-[#F8FAFC] pb-8">
            <button className="w-full py-4 bg-[#0033A0] text-white rounded-2xl text-sm font-bold hover:bg-blue-700 transition-all shadow-xl shadow-blue-600/20 flex items-center justify-center gap-2 group">
              View Full Student Record <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default StudentDetailDrawer;
