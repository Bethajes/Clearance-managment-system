import { useEffect, useState, useCallback } from 'react';
import API from '../api/axios';
import { useSocket } from '../context/SocketContext';
import OfficerLayout from '../components/officer/OfficerLayout';
import DashboardAnalytics from '../components/officer/DashboardAnalytics';
import ClearanceQueueTable from '../components/officer/ClearanceQueueTable';
import StudentDetailDrawer from '../components/officer/StudentDetailDrawer';
import {
  HoldModal, EditHoldModal, MarkResolvedModal, ApproveResolutionModal,
  ResolveHoldModal, NoteModal, HistoryModal, BulkHoldModal,
} from '../components/officer/HoldModals';

function pickPrimaryHold(holds, preferPending = false) {
  const active = (holds || []).filter((h) => h.isActive !== false);
  if (!active.length) return null;
  if (preferPending) {
    const pending = active.find((h) => h.resolutionStatus === 'PENDING_APPROVAL');
    if (pending) return pending;
  }
  const order = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
  return order.reduce((found, sev) => found || active.find((h) => h.severity === sev), null) || active[0];
}

export default function OfficerClearanceQueue() {
  const { socket } = useSocket();

  const [departments, setDepartments] = useState([]);
  const [selectedDept, setSelectedDept] = useState('');
  const [queue, setQueue] = useState([]);
  const [stats, setStats] = useState({});
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isHoldModalOpen, setIsHoldModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isMarkResolvedOpen, setIsMarkResolvedOpen] = useState(false);
  const [isApproveOpen, setIsApproveOpen] = useState(false);
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [bulkModal, setBulkModal] = useState({ open: false, action: '', ids: [] });
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [historyTimeline, setHistoryTimeline] = useState([]);
  const [bulkStudentIds, setBulkStudentIds] = useState([]);

  useEffect(() => {
    API.get('/clearance/departments').then((res) => {
      const depts = res.data.departments || [];
      setDepartments(depts);
      if (depts.length > 0) setSelectedDept(depts[0].id);
    }).catch((err) => setError(err.response?.data?.message || 'Failed to load departments.'));
  }, []);

  const fetchQueue = useCallback(async (page = 1) => {
    if (!selectedDept) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (searchQuery) params.set('search', searchQuery);
      if (statusFilter !== 'all') params.set('status', statusFilter);

      const res = await API.get(`/holds/department/${selectedDept}?${params}`);
      setStats(res.data.stats || {});
      setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0, pageSize: 20 });
      setQueue(res.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load clearance queue.');
    } finally {
      setLoading(false);
    }
  }, [selectedDept, searchQuery, statusFilter]);

  useEffect(() => { fetchQueue(1); }, [fetchQueue]);

  useEffect(() => {
    if (!socket) return;
    const handleUpdate = () => fetchQueue(pagination.page);
    socket.on('clearance-update', handleUpdate);
    return () => socket.off('clearance-update', handleUpdate);
  }, [socket, fetchQueue, pagination.page]);

  const prepareStudentHolds = async (student) => {
    if (student.holds?.length) return student;
    try {
      const res = await API.get(`/holds/student/${encodeURIComponent(student.studentId)}`);
      return { ...student, holds: res.data.activeHolds || [] };
    } catch {
      return student;
    }
  };

  const handleTableAction = async (action, student) => {
    setSelectedStudent(student);

    if (action === 'view') {
      setIsDrawerOpen(true);
      return;
    }
    if (action === 'hold') {
      setIsHoldModalOpen(true);
      return;
    }
    if (action === 'note') {
      setBulkStudentIds([]);
      setIsNoteModalOpen(true);
      return;
    }

    const enriched = await prepareStudentHolds(student);
    setSelectedStudent(enriched);

    if (action === 'editHold') {
      setIsEditModalOpen(true);
    } else if (action === 'markResolved') {
      setIsMarkResolvedOpen(true);
    } else if (action === 'approveResolution') {
      setIsApproveOpen(true);
    } else if (action === 'removeHold') {
      const top = pickPrimaryHold(enriched.holds);
      setSelectedStudent({ ...enriched, selectedHold: top });
      setIsResolveModalOpen(true);
    } else if (action === 'history') {
      try {
        const res = await API.get(`/holds/student/${encodeURIComponent(student.studentId)}`);
        setHistoryTimeline(res.data.timeline || []);
        setIsHistoryModalOpen(true);
      } catch {
        alert('Failed to load history.');
      }
    }
  };

  const handleDrawerAction = (action, student) => {
    setIsDrawerOpen(false);
    handleTableAction(action, student);
  };

  const refresh = () => fetchQueue(pagination.page);

  const handleHoldSubmit = async (formData) => {
    try {
      await API.post('/holds', {
        studentId: selectedStudent.studentId,
        departmentId: selectedDept,
        holdType: formData.holdType,
        severity: formData.severity,
        reason: formData.reason,
        expectedResolutionDate: formData.expectedResolutionDate || undefined,
        evidenceUrl: formData.evidenceUrl || undefined,
        internalNotes: formData.internalNotes || undefined,
      });
      setIsHoldModalOpen(false);
      refresh();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to place hold.');
    }
  };

  const handleEditSubmit = async (formData) => {
    try {
      await API.patch(`/holds/${formData.holdId}`, {
        holdType: formData.holdType,
        severity: formData.severity,
        reason: formData.reason,
        expectedResolutionDate: formData.expectedResolutionDate || undefined,
        internalNotes: formData.internalNotes || undefined,
      });
      setIsEditModalOpen(false);
      refresh();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update hold.');
    }
  };

  const handleMarkResolvedSubmit = async ({ resolutionNote, holdId }) => {
    const id = holdId || pickPrimaryHold(selectedStudent?.holds)?.holdId || pickPrimaryHold(selectedStudent?.holds)?.id;
    if (!id) { alert('No hold found.'); return; }
    try {
      await API.post(`/holds/${id}/mark-resolved`, { resolutionNote });
      setIsMarkResolvedOpen(false);
      refresh();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to mark resolved.');
    }
  };

  const handleApproveSubmit = async ({ holdId, approvalNote }) => {
    const id = holdId || pickPrimaryHold(selectedStudent?.holds, true)?.holdId || pickPrimaryHold(selectedStudent?.holds, true)?.id;
    if (!id) { alert('No pending hold found.'); return; }
    try {
      await API.post(`/holds/${id}/approve-resolution`, { approvalNote });
      setIsApproveOpen(false);
      refresh();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to approve resolution.');
    }
  };

  const handleResolveSubmit = async (formData) => {
    const holdId = formData.holdId || selectedStudent?.selectedHold?.holdId || selectedStudent?.selectedHold?.id;
    if (!holdId) { alert('Could not determine which hold to remove.'); return; }
    try {
      await API.delete(`/holds/${holdId}`, { data: { resolutionNote: formData.resolutionNote } });
      setIsResolveModalOpen(false);
      refresh();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to remove hold.');
    }
  };

  const handleNoteSubmit = async ({ note }) => {
    const targets = bulkStudentIds.length ? bulkStudentIds : [selectedStudent?.studentId];
    try {
      for (const studentId of targets) {
        await API.post('/holds/notes', { studentId, departmentId: selectedDept, note });
      }
      setIsNoteModalOpen(false);
      setBulkStudentIds([]);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save note.');
    }
  };

  const handleBulkAction = async (action, studentIds) => {
    if (action === 'ADD_NOTE') {
      setBulkStudentIds(studentIds);
      setIsNoteModalOpen(true);
      return;
    }
    if (action === 'SEND_NOTIFICATION') {
      alert(`Notification queued for ${studentIds.length} student(s).`);
      return;
    }
    if (['PLACE_HOLD', 'MARK_RESOLVED', 'APPROVE_RESOLUTION'].includes(action)) {
      setBulkModal({ open: true, action, ids: studentIds });
      return;
    }
    if (action === 'REMOVE_HOLD') {
      const resolutionNote = window.prompt('Enter resolution note for all selected students:');
      if (!resolutionNote?.trim()) return;
      try {
        await API.post('/holds/bulk', {
          action: 'REMOVE_HOLD', studentIds, departmentId: selectedDept, resolutionNote: resolutionNote.trim(),
        });
        refresh();
      } catch (err) {
        alert(err.response?.data?.message || 'Bulk remove failed.');
      }
    }
  };

  const handleBulkModalSubmit = async (payload) => {
    const { action, ids } = bulkModal;
    try {
      await API.post('/holds/bulk', {
        action,
        studentIds: ids,
        departmentId: selectedDept,
        reason: payload.reason,
        resolutionNote: payload.resolutionNote,
      });
      setBulkModal({ open: false, action: '', ids: [] });
      refresh();
    } catch (err) {
      alert(err.response?.data?.message || 'Bulk operation failed.');
    }
  };

  const selectedDeptName = departments.find((d) => d.id === selectedDept)?.name || 'OFFICE';

  return (
    <OfficerLayout officeName={selectedDeptName}>
      <div className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-slate-800 tracking-tight">
              Student Clearance Operations
            </h1>
            <p className="text-slate-500 font-medium mt-1 max-w-xl">
              Exception-based clearance workspace — every student is cleared by default.
              Place holds only when obligations exist, then approve resolutions to restore clearance.
            </p>
          </div>
          {departments.length > 1 && (
            <div className="bg-white p-1 rounded-2xl border border-slate-100 shadow-sm flex flex-wrap gap-1 shrink-0">
              {departments.map((dept) => (
                <button key={dept.id} type="button" onClick={() => setSelectedDept(dept.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                    selectedDept === dept.id ? 'bg-[#0033A0] text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'
                  }`}>
                  {dept.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
        )}

        <DashboardAnalytics stats={stats} />

        <ClearanceQueueTable
          data={queue}
          loading={loading}
          pagination={pagination}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          onSearch={setSearchQuery}
          onPageChange={fetchQueue}
          onAction={handleTableAction}
          onBulkAction={handleBulkAction}
        />

        <StudentDetailDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          student={selectedStudent}
          departmentId={selectedDept}
          onAction={handleDrawerAction}
        />

        <HoldModal isOpen={isHoldModalOpen} onClose={() => setIsHoldModalOpen(false)}
          onSubmit={handleHoldSubmit} student={selectedStudent} />

        <EditHoldModal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)}
          onSubmit={handleEditSubmit} student={selectedStudent} />

        <MarkResolvedModal isOpen={isMarkResolvedOpen} onClose={() => setIsMarkResolvedOpen(false)}
          onSubmit={handleMarkResolvedSubmit} student={selectedStudent} />

        <ApproveResolutionModal isOpen={isApproveOpen} onClose={() => setIsApproveOpen(false)}
          onSubmit={handleApproveSubmit} student={selectedStudent} />

        <ResolveHoldModal isOpen={isResolveModalOpen} onClose={() => setIsResolveModalOpen(false)}
          onSubmit={handleResolveSubmit} student={selectedStudent} />

        <NoteModal isOpen={isNoteModalOpen} onClose={() => { setIsNoteModalOpen(false); setBulkStudentIds([]); }}
          onSubmit={handleNoteSubmit} student={selectedStudent} bulkCount={bulkStudentIds.length} />

        <HistoryModal isOpen={isHistoryModalOpen} onClose={() => setIsHistoryModalOpen(false)}
          student={selectedStudent} timeline={historyTimeline} />

        <BulkHoldModal
          isOpen={bulkModal.open}
          onClose={() => setBulkModal({ open: false, action: '', ids: [] })}
          onSubmit={handleBulkModalSubmit}
          action={bulkModal.action}
          count={bulkModal.ids.length}
        />
      </div>
    </OfficerLayout>
  );
}
