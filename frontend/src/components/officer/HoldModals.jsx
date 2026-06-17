import { useState } from 'react';
import { 
  X, 
  AlertTriangle, 
  Calendar, 
  MessageSquare, 
  Tag, 
  AlertCircle,
  CheckCircle2,
  Info
} from 'lucide-react';

export const HoldModal = ({ isOpen, onClose, onSubmit, student }) => {
  const [formData, setFormData] = useState({
    issueType: 'Unreturned Book',
    severity: 'MEDIUM',
    comment: '',
    expectedResolutionDate: '',
    supportingNotes: ''
  });

  if (!isOpen) return null;

  const issueTypes = [
    'Unreturned Book',
    'Unpaid Fee',
    'Dorm Damage',
    'Missing Equipment',
    'Academic Discrepancy',
    'Other'
  ];

  const severities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden animate-in zoom-in duration-300">
        {/* Header */}
        <div className="bg-amber-500 px-8 py-6 text-white flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-xl">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight">Place Operational HOLD</h2>
              <p className="text-amber-50 text-xs font-medium opacity-90">Prevent clearance for {student?.studentName}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-6">
          <div className="grid grid-cols-2 gap-4">
            {/* Issue Type */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                <Tag className="w-3 h-3" /> Issue Type
              </label>
              <select 
                value={formData.issueType}
                onChange={(e) => setFormData({...formData, issueType: e.target.value})}
                className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium focus:ring-2 focus:ring-amber-500/20 transition-all outline-none"
              >
                {issueTypes.map(type => <option key={type} value={type}>{type}</option>)}
              </select>
            </div>

            {/* Severity */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                <AlertCircle className="w-3 h-3" /> Severity Level
              </label>
              <select 
                value={formData.severity}
                onChange={(e) => setFormData({...formData, severity: e.target.value})}
                className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium focus:ring-2 focus:ring-amber-500/20 transition-all outline-none"
              >
                {severities.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          {/* Comment */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
              <MessageSquare className="w-3 h-3" /> Officer's Comment
            </label>
            <textarea 
              required
              value={formData.comment}
              onChange={(e) => setFormData({...formData, comment: e.target.value})}
              placeholder="Detailed explanation for the hold..."
              className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium focus:ring-2 focus:ring-amber-500/20 transition-all outline-none resize-none min-h-[100px]"
            />
          </div>

          {/* Expected Date */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
              <Calendar className="w-3 h-3" /> Expected Resolution
            </label>
            <input 
              type="date"
              value={formData.expectedResolutionDate}
              onChange={(e) => setFormData({...formData, expectedResolutionDate: e.target.value})}
              className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium focus:ring-2 focus:ring-amber-500/20 transition-all outline-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="pt-4 flex items-center gap-3">
            <button 
              type="button" 
              onClick={onClose}
              className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl text-sm font-bold hover:bg-slate-200 transition-all"
            >
              Cancel
            </button>
            <button 
              type="submit"
              className="flex-[2] py-4 bg-amber-500 text-white rounded-2xl text-sm font-bold hover:bg-amber-600 transition-all shadow-lg shadow-amber-500/25 active:scale-[0.98]"
            >
              Confirm Operational HOLD
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const ResolveHoldModal = ({ isOpen, onClose, onSubmit, student }) => {
  const [resolutionNote, setResolutionNote] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({ resolutionNote });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden animate-in zoom-in duration-300">
        {/* Header */}
        <div className="bg-emerald-600 px-8 py-6 text-white flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight">Resolve HOLD Case</h2>
              <p className="text-emerald-50 text-xs font-medium opacity-90">Restore clearance status for {student?.studentName}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-6">
          <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 flex gap-4">
            <Info className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider mb-1">Impact of Resolution</p>
              <p className="text-sm text-emerald-700 leading-relaxed">
                Resolving this hold will mark the student as cleared from your office. This action will be logged in the permanent audit trail.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
              <MessageSquare className="w-3 h-3" /> Resolution Notes
            </label>
            <textarea 
              required
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="Describe how the issue was resolved (e.g., 'Book returned', 'Fine paid')..."
              className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium focus:ring-2 focus:ring-emerald-500/20 transition-all outline-none resize-none min-h-[120px]"
            />
          </div>

          <div className="pt-4 flex items-center gap-3">
            <button 
              type="button" 
              onClick={onClose}
              className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl text-sm font-bold hover:bg-slate-200 transition-all"
            >
              Cancel
            </button>
            <button 
              type="submit"
              className="flex-[2] py-4 bg-emerald-600 text-white rounded-2xl text-sm font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-600/25 active:scale-[0.98]"
            >
              Verify & Resolve HOLD
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
