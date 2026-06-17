import { useEffect, useState, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import API from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import OfficerLayout from '../components/officer/OfficerLayout';
import DashboardAnalytics from '../components/officer/DashboardAnalytics';
import ClearanceQueueTable from '../components/officer/ClearanceQueueTable';
import StudentDetailDrawer from '../components/officer/StudentDetailDrawer';
import { HoldModal, ResolveHoldModal } from '../components/officer/HoldModals';

export default function OfficerClearanceQueue() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const location = useLocation();

  // State
  const [departments, setDepartments] = useState([]);
  const [selectedDept, setSelectedDept] = useState('');
  const [queue, setQueue] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // UI State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isHoldModalOpen, setIsHoldModalOpen] = useState(false);
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);

  // Derived filters based on route
  const currentView = useMemo(() => {
    const path = location.pathname;
    if (path.includes('/holds')) return 'HOLD';
    if (path.includes('/resolved')) return 'RESOLVED';
    if (path.includes('/queue')) return 'ALL';
    return 'DASHBOARD';
  }, [location.pathname]);

  // Filtered queue based on current view
  const filteredQueue = useMemo(() => {
    if (currentView === 'DASHBOARD' || currentView === 'ALL') return queue;
    if (currentView === 'HOLD') return queue.filter(item => item.status === 'HOLD');
    if (currentView === 'RESOLVED') return queue.filter(item => item.status === 'APPROVED'); // Assuming resolved goes back to approved
    return queue;
  }, [queue, currentView]);

  // Fetch departments
  useEffect(() => {
    const fetchDepts = async () => {
      try {
        const res = await API.get('/clearance/departments');
        const depts = res.data.departments || [];
        setDepartments(depts);
        if (depts.length > 0) setSelectedDept(depts[0].id);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load departments.');
      }
    };
    fetchDepts();
  }, []);

  const fetchAnalytics = useCallback(async () => {
    try {
      const res = await API.get('/clearance/analytics');
      setAnalytics(res.data);
    } catch (err) {
      console.warn('Failed to fetch analytics:', err);
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    if (!selectedDept) return;
    setLoading(true);
    try {
      const res = await API.get(`/clearance/department/${selectedDept}/queue`);
      // Transform data for our new table
      const transformedData = (res.data.data || []).map(item => ({
        id: item.approvalId,
        studentName: item.studentName,
        studentId: item.studentId,
        department: item.department || 'N/A',
        status: item.status, // PENDING, APPROVED, HOLD, REJECTED
        issueType: item.issueType || (item.status === 'HOLD' ? 'Operational Hold' : ''),
        severity: item.severity || (item.status === 'HOLD' ? 'MEDIUM' : null),
        updatedAt: item.updatedAt || item.requestedAt,
        requestedAt: item.requestedAt,
        email: item.studentEmail,
        ...item
      }));
      setQueue(transformedData);
    } catch (err) {
      setError('Failed to load clearance queue.');
    } finally {
      setLoading(false);
    }
  }, [selectedDept]);

  useEffect(() => { 
    fetchQueue(); 
    fetchAnalytics();
  }, [fetchQueue, fetchAnalytics]);

  // Real-time updates
  useEffect(() => {
    if (!socket) return;
    const handleUpdate = () => {
      fetchQueue();
      fetchAnalytics();
    };
    socket.on('verification:status-changed', handleUpdate);
    socket.on('verification:completed', handleUpdate);
    return () => {
      socket.off('verification:status-changed', handleUpdate);
      socket.off('verification:completed', handleUpdate);
    };
  }, [socket, fetchQueue, fetchAnalytics]);

  const handleTableAction = (action, student) => {
    setSelectedStudent(student);
    if (action === 'view') setIsDrawerOpen(true);
    if (action === 'hold') setIsHoldModalOpen(true);
    if (action === 'resolve') setIsResolveModalOpen(true);
    if (action === 'history') {
      setSelectedStudent(student);
      setIsDrawerOpen(true); // History is in the drawer
    }
  };

  const handleHoldSubmit = async (formData) => {
    try {
      await API.post(`/clearance/hold/${selectedStudent.approvalId}`, { 
        comment: formData.comment,
        issueType: formData.issueType,
        severity: formData.severity,
        expectedResolutionDate: formData.expectedResolutionDate
      });
      setIsHoldModalOpen(false);
      fetchQueue();
      fetchAnalytics();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to place hold.');
    }
  };

  const handleResolveSubmit = async (formData) => {
    try {
      // Use 'approve' endpoint to resolve hold (restores to approved state)
      await API.post(`/clearance/approve/${selectedStudent.approvalId}`, { 
        comment: formData.resolutionNote 
      });
      setIsResolveModalOpen(false);
      fetchQueue();
      fetchAnalytics();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to resolve hold.');
    }
  };

  // Prepare stats for DashboardAnalytics
  const stats = useMemo(() => {
    if (!analytics) return {};
    const counts = analytics.statusCounts || {};
    return {
      totalProcessed: Object.values(counts).reduce((a, b) => a + b, 0),
      holdCount: counts.HOLD || 0,
      approvedCount: counts.APPROVED || 0,
      pendingCount: (counts.PENDING || 0) + (counts.PARTIALLY_CLEARED || 0),
      activeHold: counts.HOLD || 0,
      resolvedCount: 0, // Mock for now
      completionRate: 94.2, // Mock for now
      avgResolutionTime: 2.4 // Mock for now
    };
  }, [analytics]);

  const selectedDeptName = departments.find(d => d.id === selectedDept)?.name || 'OFFICE';

  return (
    <OfficerLayout officeName={selectedDeptName}>
      <div className="space-y-10">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-slate-800 tracking-tight">Operations Dashboard</h1>
            <p className="text-slate-500 font-medium">Manage student clearance exceptions and operational holds.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="bg-white p-1 rounded-2xl border border-slate-100 shadow-sm flex">
              {departments.map(dept => (
                <button
                  key={dept.id}
                  onClick={() => setSelectedDept(dept.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                    selectedDept === dept.id 
                      ? 'bg-[#0033A0] text-white shadow-md' 
                      : 'text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  {dept.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Analytics Section - Only show on dashboard */}
        {currentView === 'DASHBOARD' && <DashboardAnalytics stats={stats} />}

        {/* Queue Table Section */}
        <ClearanceQueueTable 
          data={filteredQueue} 
          onAction={handleTableAction} 
        />

        {/* Modals & Drawers */}
        <StudentDetailDrawer 
          isOpen={isDrawerOpen} 
          onClose={() => setIsDrawerOpen(false)} 
          student={selectedStudent} 
        />

        <HoldModal 
          isOpen={isHoldModalOpen} 
          onClose={() => setIsHoldModalOpen(false)} 
          onSubmit={handleHoldSubmit}
          student={selectedStudent}
        />

        <ResolveHoldModal 
          isOpen={isResolveModalOpen} 
          onClose={() => setIsResolveModalOpen(false)} 
          onSubmit={handleResolveSubmit}
          student={selectedStudent}
        />
      </div>
    </OfficerLayout>
  );
}
