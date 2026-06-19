import { useState, useEffect } from 'react';
import {
  X, AlertTriangle, Calendar, MessageSquare, Tag, AlertCircle,
  CheckCircle2, Info, Upload, Paperclip, Edit3,
} from 'lucide-react';
import API from '../../api/axios';
import { HOLD_TYPE_LABELS } from './studentUtils';

const HOLD_TYPES = Object.entries(HOLD_TYPE_LABELS).map(([value, label]) => ({ value, label }));
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export const HoldModal = ({ isOpen, onClose, onSubmit, student }) => {
  const [formData, setFormData] = useState({
    holdType: 'UNRETURNED_BOOK',
    severity: 'MEDIUM',
    reason: '',
    expectedResolutionDate: '',
    internalNotes: '',
    evidenceFile: null,
  });
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFormData({
        holdType: 'UNRETURNED_BOOK', severity: 'MEDIUM', reason: '',
        expectedResolutionDate: '', internalNotes: '', evidenceFile: null,
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    let evidenceUrl = null;
    if (formData.evidenceFile) {
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append('evidence', formData.evidenceFile);
        const res = await API.post('/holds/evidence', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        evidenceUrl = res.data.evidenceUrl;
      } catch {
        alert('Evidence upload failed. Hold will be placed without attachment.');
      } finally {
        setUploading(false);
      }
    }
    onSubmit({ ...formData, evidenceUrl });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
        <div className="bg-red-600 px-8 py-6 text-white flex justify-between items-center sticky top-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-xl"><AlertTriangle className="w-6 h-6" /></div>
            <div>
              <h2 className="text-xl font-bold tracking-tight">Place Hold</h2>
              <p className="text-red-100 text-xs font-medium">{student?.studentName} · {student?.studentId}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                <Tag className="w-3 h-3" /> Hold Category
              </label>
              <select value={formData.holdType} onChange={(e) => setFormData({ ...formData, holdType: e.target.value })}
                className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none focus:ring-2 focus:ring-red-400/20">
                {HOLD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                <AlertCircle className="w-3 h-3" /> Severity
              </label>
              <select value={formData.severity} onChange={(e) => setFormData({ ...formData, severity: e.target.value })}
                className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none focus:ring-2 focus:ring-red-400/20">
                {SEVERITIES.map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
              <MessageSquare className="w-3 h-3" /> Reason *
            </label>
            <textarea required value={formData.reason} onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
              placeholder="Describe the obligation clearly..."
              className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none focus:ring-2 focus:ring-red-400/20 resize-none min-h-[100px]" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
              <Calendar className="w-3 h-3" /> Expected Resolution Date
            </label>
            <input type="date" value={formData.expectedResolutionDate}
              onChange={(e) => setFormData({ ...formData, expectedResolutionDate: e.target.value })}
              className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none focus:ring-2 focus:ring-red-400/20" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
              <Paperclip className="w-3 h-3" /> Evidence Attachment
            </label>
            <label className="flex items-center gap-3 w-full bg-slate-50 rounded-2xl px-4 py-3 cursor-pointer hover:bg-slate-100 transition-all">
              <Upload className="w-4 h-4 text-slate-400" />
              <span className="text-sm text-slate-500 truncate">
                {formData.evidenceFile ? formData.evidenceFile.name : 'Image, PDF, or document'}
              </span>
              <input type="file" accept="image/*,.pdf,.doc,.docx" className="hidden"
                onChange={(e) => setFormData({ ...formData, evidenceFile: e.target.files?.[0] || null })} />
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Internal Notes</label>
            <textarea value={formData.internalNotes} onChange={(e) => setFormData({ ...formData, internalNotes: e.target.value })}
              placeholder="Officer-only notes (not visible to student)..."
              className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none min-h-[60px]" />
          </div>

          <div className="pt-2 flex gap-3">
            <button type="button" onClick={onClose}
              className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl text-sm font-bold hover:bg-slate-200">Cancel</button>
            <button type="submit" disabled={uploading}
              className="flex-[2] py-4 bg-red-600 text-white rounded-2xl text-sm font-bold hover:bg-red-700 shadow-lg shadow-red-600/25 disabled:opacity-60">
              {uploading ? 'Uploading…' : 'Create Hold'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const EditHoldModal = ({ isOpen, onClose, onSubmit, student }) => {
  const activeHolds = (student?.holds || []).filter(
    (h) => h.isActive !== false && h.resolutionStatus !== 'PENDING_APPROVAL'
  );
  const [selectedHoldId, setSelectedHoldId] = useState('');
  const [formData, setFormData] = useState({ holdType: 'OTHER', severity: 'MEDIUM', reason: '', expectedResolutionDate: '', internalNotes: '' });

  useEffect(() => {
    if (isOpen && activeHolds.length) {
      const hold = activeHolds[0];
      const id = hold.holdId || hold.id;
      setSelectedHoldId(id);
      setFormData({
        holdType: hold.holdType || 'OTHER',
        severity: hold.severity || 'MEDIUM',
        reason: hold.reason || '',
        expectedResolutionDate: hold.expectedResolutionDate?.slice?.(0, 10) || '',
        internalNotes: hold.internalNotes || '',
      });
    }
  }, [isOpen, student]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({ holdId: selectedHoldId, ...formData });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden">
        <div className="bg-amber-500 px-8 py-6 text-white flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-xl"><Edit3 className="w-6 h-6" /></div>
            <div>
              <h2 className="text-xl font-bold">Edit Hold</h2>
              <p className="text-amber-100 text-xs">{student?.studentName}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-8 space-y-4">
          {activeHolds.length > 1 && (
            <select value={selectedHoldId} onChange={(e) => setSelectedHoldId(e.target.value)}
              className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm font-medium outline-none">
              {activeHolds.map((h) => (
                <option key={h.holdId || h.id} value={h.holdId || h.id}>
                  {HOLD_TYPE_LABELS[h.holdType]} — {h.reason?.slice(0, 40)}
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-2 gap-4">
            <select value={formData.holdType} onChange={(e) => setFormData({ ...formData, holdType: e.target.value })}
              className="bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none">
              {HOLD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <select value={formData.severity} onChange={(e) => setFormData({ ...formData, severity: e.target.value })}
              className="bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none">
              {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <textarea required value={formData.reason} onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
            className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none resize-none min-h-[80px]" />
          <input type="date" value={formData.expectedResolutionDate}
            onChange={(e) => setFormData({ ...formData, expectedResolutionDate: e.target.value })}
            className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none" />
          <textarea value={formData.internalNotes} onChange={(e) => setFormData({ ...formData, internalNotes: e.target.value })}
            placeholder="Internal notes..."
            className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none resize-none min-h-[60px]" />
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-3 bg-slate-100 rounded-2xl text-sm font-bold">Cancel</button>
            <button type="submit" className="flex-[2] py-3 bg-amber-500 text-white rounded-2xl text-sm font-bold">Save Changes</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const MarkResolvedModal = ({ isOpen, onClose, onSubmit, student }) => {
  const [resolutionNote, setResolutionNote] = useState('');
  const [selectedHoldId, setSelectedHoldId] = useState('');
  const activeHolds = (student?.holds || []).filter(
    (h) => h.isActive !== false && h.resolutionStatus !== 'PENDING_APPROVAL'
  );

  useEffect(() => {
    if (isOpen && activeHolds.length) {
      setSelectedHoldId(activeHolds[0]?.holdId || activeHolds[0]?.id || '');
      setResolutionNote('');
    }
  }, [isOpen, student]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({ resolutionNote, holdId: selectedHoldId });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden">
        <div className="bg-blue-600 px-8 py-6 text-white flex justify-between items-center">
          <div>
            <h2 className="text-xl font-bold">🔵 Mark Resolved</h2>
            <p className="text-blue-100 text-xs mt-1">{student?.studentName} · {student?.studentId}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-8 space-y-5">
          {activeHolds.length > 1 && (
            <select value={selectedHoldId} onChange={(e) => setSelectedHoldId(e.target.value)}
              className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none">
              {activeHolds.map((h) => (
                <option key={h.holdId || h.id} value={h.holdId || h.id}>
                  {HOLD_TYPE_LABELS[h.holdType]} — {h.reason?.slice(0, 40)}
                </option>
              ))}
            </select>
          )}
          <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 flex gap-3">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <p className="text-xs text-blue-800">
              Student status will change to <strong>Resolved Waiting Approval</strong>.
              Guards will see a warning until you approve the resolution.
            </p>
          </div>
          <textarea required value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="Describe how the issue was resolved (e.g. book returned, fee paid)..."
            className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none resize-none min-h-[100px]" />
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-3 bg-slate-100 rounded-2xl text-sm font-bold">Cancel</button>
            <button type="submit" className="flex-[2] py-3 bg-blue-600 text-white rounded-2xl text-sm font-bold">Mark Resolved</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const ApproveResolutionModal = ({ isOpen, onClose, onSubmit, student }) => {
  const [approvalNote, setApprovalNote] = useState('');
  const pendingHolds = (student?.holds || []).filter(
    (h) => h.isActive !== false && h.resolutionStatus === 'PENDING_APPROVAL'
  );
  const [selectedHoldId, setSelectedHoldId] = useState('');

  useEffect(() => {
    if (isOpen && pendingHolds.length) {
      setSelectedHoldId(pendingHolds[0]?.holdId || pendingHolds[0]?.id || '');
      setApprovalNote('');
    }
  }, [isOpen, student]);

  if (!isOpen) return null;

  const selectedHold = pendingHolds.find((h) => (h.holdId || h.id) === selectedHoldId) || pendingHolds[0];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden">
        <div className="bg-emerald-600 px-8 py-6 text-white flex justify-between items-center">
          <div>
            <h2 className="text-xl font-bold">✅ Approve Resolution</h2>
            <p className="text-emerald-100 text-xs mt-1">{student?.studentName}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-8 space-y-5">
          {pendingHolds.length > 1 && (
            <select value={selectedHoldId} onChange={(e) => setSelectedHoldId(e.target.value)}
              className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none">
              {pendingHolds.map((h) => (
                <option key={h.holdId || h.id} value={h.holdId || h.id}>
                  {HOLD_TYPE_LABELS[h.holdType]} — {h.resolutionNote?.slice(0, 40) || h.reason?.slice(0, 40)}
                </option>
              ))}
            </select>
          )}
          {selectedHold && (
            <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4">
              <p className="text-xs font-bold text-blue-800 uppercase mb-1">Resolution Evidence</p>
              <p className="text-sm text-blue-900">{selectedHold.resolutionNote || 'No resolution note provided.'}</p>
            </div>
          )}
          <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4">
            <p className="text-sm font-bold text-emerald-900">Approve this resolution and restore student clearance?</p>
            <p className="text-xs text-emerald-700 mt-1">
              This will remove the active hold and update the student dashboard, guard dashboard, and notifications instantly.
            </p>
          </div>
          <textarea value={approvalNote} onChange={(e) => setApprovalNote(e.target.value)}
            placeholder="Optional approval note..."
            className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none resize-none min-h-[60px]" />
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-3 bg-slate-100 rounded-2xl text-sm font-bold">Cancel</button>
            <button type="button" onClick={() => onSubmit({ holdId: selectedHoldId, approvalNote })}
              className="flex-[2] py-3 bg-emerald-600 text-white rounded-2xl text-sm font-bold hover:bg-emerald-700">
              Approve Resolution
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ResolveHoldModal = ({ isOpen, onClose, onSubmit, student }) => {
  const [resolutionNote, setResolutionNote] = useState('');
  const [selectedHoldId, setSelectedHoldId] = useState('');
  const activeHolds = (student?.holds || []).filter((h) => h.isActive !== false);

  useEffect(() => {
    if (isOpen && activeHolds.length) {
      const order = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
      const top = order.reduce((found, sev) => found || activeHolds.find((h) => h.severity === sev), null);
      setSelectedHoldId(student?.selectedHold?.holdId || student?.selectedHold?.id || top?.holdId || top?.id || '');
      setResolutionNote('');
    }
  }, [isOpen, student]);

  if (!isOpen) return null;

  const holdToResolve = activeHolds.find((h) => (h.holdId || h.id) === selectedHoldId) || activeHolds[0];

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!window.confirm('Force-remove this hold without the resolution workflow?')) return;
    onSubmit({ resolutionNote, holdId: selectedHoldId || holdToResolve?.holdId || holdToResolve?.id });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden">
        <div className="bg-emerald-600 px-8 py-6 text-white flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-xl"><CheckCircle2 className="w-6 h-6" /></div>
            <div>
              <h2 className="text-xl font-bold">🔓 Remove Hold</h2>
              <p className="text-emerald-100 text-xs font-medium">{student?.studentName} · {student?.studentId}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-5">
          {activeHolds.length > 1 && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Select Hold</label>
              <select value={selectedHoldId} onChange={(e) => setSelectedHoldId(e.target.value)}
                className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none">
                {activeHolds.map((h) => (
                  <option key={h.holdId || h.id} value={h.holdId || h.id}>
                    {HOLD_TYPE_LABELS[h.holdType] || h.holdType} · {h.severity} — {h.reason?.slice(0, 40)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {holdToResolve && (
            <div className="bg-red-50 border border-red-100 rounded-2xl p-4">
              <p className="text-xs font-bold text-red-800 uppercase tracking-wider mb-1">Hold to Remove</p>
              <p className="text-sm text-red-700">{holdToResolve.reason}</p>
            </div>
          )}

          <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 flex gap-3">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-800">
              This bypasses the resolution workflow. Prefer <strong>Mark Resolved → Approve</strong> for audit trail.
            </p>
          </div>

          <textarea required value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="Reason for force removal..."
            className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none min-h-[100px]" />

          <div className="pt-2 flex gap-3">
            <button type="button" onClick={onClose}
              className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl text-sm font-bold hover:bg-slate-200">Cancel</button>
            <button type="submit"
              className="flex-[2] py-4 bg-emerald-600 text-white rounded-2xl text-sm font-bold hover:bg-emerald-700">
              🔓 Remove Hold
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const NoteModal = ({ isOpen, onClose, onSubmit, student, bulkCount = 0 }) => {
  const [note, setNote] = useState('');
  useEffect(() => { if (isOpen) setNote(''); }, [isOpen]);
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-md rounded-[32px] shadow-2xl overflow-hidden">
        <div className="bg-slate-800 px-8 py-6 text-white flex justify-between items-center">
          <div>
            <h2 className="text-xl font-bold">📝 Add Note</h2>
            <p className="text-slate-300 text-xs mt-1">
              {bulkCount > 1 ? `${bulkCount} students selected` : `${student?.studentName} · ${student?.studentId}`}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSubmit({ note }); }} className="p-8 space-y-5">
          <textarea required value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Officer note for the student record..."
            className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none min-h-[120px]" />
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-3 bg-slate-100 rounded-2xl text-sm font-bold">Cancel</button>
            <button type="submit" className="flex-[2] py-3 bg-slate-800 text-white rounded-2xl text-sm font-bold">Save Note</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const BulkHoldModal = ({ isOpen, onClose, onSubmit, action, count = 0 }) => {
  const [text, setText] = useState('');
  useEffect(() => { if (isOpen) setText(''); }, [isOpen]);
  if (!isOpen) return null;

  const labels = {
    PLACE_HOLD: { title: '🔴 Bulk Place Hold', placeholder: 'Enter hold reason for all selected students...', field: 'reason' },
    MARK_RESOLVED: { title: '🔵 Bulk Mark Resolved', placeholder: 'Describe how issues were resolved...', field: 'resolutionNote' },
    APPROVE_RESOLUTION: { title: '✅ Bulk Approve Resolutions', placeholder: 'Optional approval note...', field: 'resolutionNote', optional: true },
  };
  const cfg = labels[action] || labels.PLACE_HOLD;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-md rounded-[32px] shadow-2xl overflow-hidden">
        <div className="bg-[#0033A0] px-8 py-6 text-white">
          <h2 className="text-xl font-bold">{cfg.title}</h2>
          <p className="text-blue-100 text-xs mt-1">{count} students selected</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSubmit({ [cfg.field]: text }); }} className="p-8 space-y-5">
          <textarea required={!cfg.optional} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={cfg.placeholder}
            className="w-full bg-slate-50 rounded-2xl px-4 py-3 text-sm outline-none resize-none min-h-[100px]" />
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-3 bg-slate-100 rounded-2xl text-sm font-bold">Cancel</button>
            <button type="submit" className="flex-[2] py-3 bg-[#0033A0] text-white rounded-2xl text-sm font-bold">Confirm</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const HistoryModal = ({ isOpen, onClose, student, timeline = [] }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden max-h-[80vh] flex flex-col">
        <div className="bg-[#0033A0] px-8 py-6 text-white flex justify-between items-center shrink-0">
          <div>
            <h2 className="text-xl font-bold">📜 Hold History</h2>
            <p className="text-blue-100 text-xs mt-1">{student?.studentName} · {student?.studentId}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-8 overflow-y-auto space-y-4 flex-1">
          {timeline.length > 0 ? timeline.map((entry, i) => (
            <div key={entry.id || i} className="relative pl-6 border-l-2 border-slate-100 pb-4">
              <div className="absolute -left-[5px] top-1 w-2 h-2 rounded-full bg-[#0033A0]" />
              <p className="text-[10px] font-bold text-slate-400 uppercase">
                {new Date(entry.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
              <p className="text-sm font-bold text-slate-800 mt-0.5">{entry.title}</p>
              <p className="text-xs text-slate-500 mt-1">{entry.reason}</p>
              {entry.officer && <p className="text-[10px] text-slate-400 mt-1">Officer: {entry.officer}{entry.office ? ` · ${entry.office}` : ''}</p>}
            </div>
          )) : (
            <p className="text-center text-slate-400 text-sm py-8">No hold history recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};
