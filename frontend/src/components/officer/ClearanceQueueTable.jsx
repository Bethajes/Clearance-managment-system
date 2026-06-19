import { useState, useMemo, useCallback } from 'react';
import {
  Search, ArrowUpDown, Download, CheckSquare, Square, Filter, Mail,
} from 'lucide-react';
import { buildPhotoUrl } from '../../utils/photoUrl';
import {
  deriveClearanceStatus, parseStudentYear, parseStudentProgram,
  STATUS_STYLES, getStudentActions,
} from './studentUtils';

const FILTER_TABS = [
  { key: 'all', label: 'All Students' },
  { key: 'cleared', label: 'Cleared Students' },
  { key: 'on_hold', label: 'Students On Hold' },
  { key: 'resolved_waiting', label: 'Resolved Waiting Approval' },
  { key: 'high_severity', label: 'High Severity Holds' },
  { key: 'recently_updated', label: 'Recently Updated' },
];

const ACTION_CONFIG = {
  view: { label: 'View', emoji: '👁', className: 'bg-slate-100 text-slate-700 hover:bg-slate-200' },
  placeHold: { label: 'Place Hold', emoji: '🔴', className: 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-100' },
  editHold: { label: 'Edit Hold', emoji: '📝', className: 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-100' },
  markResolved: { label: 'Mark Resolved', emoji: '🔵', className: 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-100' },
  addNote: { label: 'Add Note', emoji: '💬', className: 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200' },
  viewHistory: { label: 'History', emoji: '📜', className: 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-100' },
  removeHold: { label: 'Remove Hold', emoji: '🔓', className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200', alwaysShowLabel: true },
  approveResolution: { label: 'Approve Resolution', emoji: '✅', className: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm', alwaysShowLabel: true },
};

const ActionButton = ({ action, onClick, title }) => {
  const cfg = ACTION_CONFIG[action];
  if (!cfg) return null;
  const showLabel = cfg.alwaysShowLabel || true;
  return (
    <button
      type="button"
      onClick={onClick}
      title={title || cfg.label}
      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap ${cfg.className}`}
    >
      <span>{cfg.emoji}</span>
      {showLabel && <span>{cfg.label}</span>}
    </button>
  );
};

const SkeletonRow = () => (
  <tr className="animate-pulse">
    {Array.from({ length: 11 }).map((_, i) => (
      <td key={i} className="px-4 py-3">
        <div className="h-4 bg-slate-100 rounded-lg w-full" />
      </td>
    ))}
  </tr>
);

const ClearanceQueueTable = ({
  data = [],
  loading = false,
  pagination = {},
  statusFilter = 'all',
  onStatusFilterChange,
  onSearch,
  onPageChange,
  onAction,
  onBulkAction,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'studentName', direction: 'asc' });
  const [selected, setSelected] = useState(new Set());
  const [programFilter, setProgramFilter] = useState('');

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    onSearch?.(searchTerm);
  };

  const filtered = useMemo(() => {
    let result = [...data];
    if (programFilter) {
      result = result.filter((item) =>
        (item.program || item.department || '').toLowerCase().includes(programFilter.toLowerCase())
      );
    }
    result.sort((a, b) => {
      const av = a[sortConfig.key] ?? '';
      const bv = b[sortConfig.key] ?? '';
      if (av < bv) return sortConfig.direction === 'asc' ? -1 : 1;
      if (av > bv) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });
    return result;
  }, [data, sortConfig, programFilter]);

  const toggleSelect = (studentId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selected.size === filtered.length) setSelected(new Set());
    else setSelected(new Set(filtered.map((r) => r.studentId)));
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const exportSelected = useCallback(() => {
    const rows = filtered.filter((r) => selected.has(r.studentId));
    const headers = ['Student ID', 'Name', 'Department', 'Program', 'Year', 'Status', 'Holds', 'Last Activity'];
    const csv = [
      headers.join(','),
      ...rows.map((r) => {
        const status = deriveClearanceStatus(r.activeHoldsCount, r.globalActiveHolds || r.holds, r.statusKey);
        return [
          r.studentId,
          `"${r.studentName}"`,
          `"${r.department || ''}"`,
          `"${parseStudentProgram(r)}"`,
          parseStudentYear(r.studentId),
          status.label,
          r.activeHoldsCount ?? 0,
          r.lastUpdated ? new Date(r.lastUpdated).toISOString() : '',
        ].join(',');
      }),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clearance-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filtered, selected]);

  const { page = 1, totalPages = 1, total = 0, pageSize = 20 } = pagination;

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
      {/* Toolbar */}
      <div className="p-6 border-b border-slate-100 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-bold text-slate-800">Student Registry</h3>
            <span className="bg-[#0033A0]/10 text-[#0033A0] text-xs font-bold px-2.5 py-1 rounded-full">
              {total || filtered.length} Students
            </span>
          </div>

          <form onSubmit={handleSearchSubmit} className="relative flex gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search name, ID, program, department..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2.5 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0033A0]/10 w-full md:w-80 outline-none"
              />
            </div>
            <button type="submit" className="px-4 py-2.5 bg-[#0033A0] text-white rounded-xl text-xs font-bold hover:bg-blue-800 transition-all">
              Search
            </button>
          </form>
        </div>

        {/* Filter tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => onStatusFilterChange?.(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === tab.key
                  ? 'bg-[#0033A0] text-white shadow-sm'
                  : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <select
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="ml-auto bg-slate-50 border-none rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 outline-none"
          >
            <option value="">All Programs</option>
            {[...new Set(data.map((d) => d.department).filter(Boolean))].map((dept) => (
              <option key={dept} value={dept}>{dept}</option>
            ))}
          </select>
        </div>

        {/* Bulk actions bar */}
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-[#0033A0]/5 border border-[#0033A0]/10 rounded-2xl px-4 py-3">
            <span className="text-xs font-bold text-[#0033A0] mr-1">{selected.size} selected</span>
            <button
              onClick={() => onBulkAction?.('PLACE_HOLD', [...selected])}
              className="px-3 py-1.5 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700"
            >
              🔴 Place Hold
            </button>
            <button
              onClick={() => onBulkAction?.('MARK_RESOLVED', [...selected])}
              className="px-3 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700"
            >
              🔵 Mark Resolved
            </button>
            <button
              onClick={() => onBulkAction?.('APPROVE_RESOLUTION', [...selected])}
              className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700"
            >
              ✅ Approve Resolutions
            </button>
            <button
              onClick={() => onBulkAction?.('ADD_NOTE', [...selected])}
              className="px-3 py-1.5 bg-slate-700 text-white rounded-xl text-xs font-bold hover:bg-slate-800"
            >
              💬 Add Notes
            </button>
            <button
              onClick={exportSelected}
              className="px-3 py-1.5 bg-white text-slate-600 border border-slate-200 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5 inline mr-1" />Export Report
            </button>
            <button
              onClick={() => onBulkAction?.('SEND_NOTIFICATION', [...selected])}
              className="px-3 py-1.5 bg-white text-slate-600 border border-slate-200 rounded-xl text-xs font-bold hover:bg-slate-50 ml-auto"
            >
              <Mail className="w-3.5 h-3.5 inline mr-1" />Send Notifications
            </button>
          </div>
        )}
      </div>

      {/* Table with sticky header */}
      <div className="overflow-x-auto max-h-[calc(100vh-22rem)] overflow-y-auto">
        <table className="w-full text-left border-collapse min-w-[1200px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-slate-50/95 backdrop-blur border-b border-slate-100 shadow-sm">
              <th className="px-4 py-3 w-10">
                <button type="button" onClick={toggleSelectAll} className="text-slate-400 hover:text-[#0033A0]">
                  {selected.size === filtered.length && filtered.length > 0
                    ? <CheckSquare className="w-4 h-4" />
                    : <Square className="w-4 h-4" />}
                </button>
              </th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Photo</th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                <button type="button" onClick={() => handleSort('studentName')} className="flex items-center gap-1 hover:text-slate-600">
                  Full Name <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Student ID</th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Department</th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Program</th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Year</th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Status</th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">
                <button type="button" onClick={() => handleSort('activeHoldsCount')} className="flex items-center gap-1 hover:text-slate-600 mx-auto">
                  Holds <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                <button type="button" onClick={() => handleSort('lastUpdated')} className="flex items-center gap-1 hover:text-slate-600">
                  Last Activity <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right min-w-[340px]">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)
            ) : filtered.length > 0 ? filtered.map((item) => {
              const holdCount = parseInt(item.activeHoldsCount ?? 0, 10);
              const status = deriveClearanceStatus(holdCount, item.globalActiveHolds || item.holds, item.statusKey);
              const isSelected = selected.has(item.studentId);
              const deptHoldCount = parseInt(item.deptHoldsCount ?? 0, 10);
              const actions = getStudentActions(item);

              return (
                <tr key={item.studentId} className={`hover:bg-slate-50/60 transition-colors ${isSelected ? 'bg-blue-50/30' : ''}`}>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => toggleSelect(item.studentId)} className="text-slate-400 hover:text-[#0033A0]">
                      {isSelected ? <CheckSquare className="w-4 h-4 text-[#0033A0]" /> : <Square className="w-4 h-4" />}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    {item.photo ? (
                      <img src={buildPhotoUrl(item.photo)} alt={item.studentName}
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200" />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-[#0033A0] font-bold border border-slate-200 text-sm">
                        {item.studentName?.charAt(0)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-sm font-bold text-slate-800">{item.studentName}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-mono text-slate-500">{item.studentId}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-sm text-slate-600">{item.department || '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-sm text-slate-600">{parseStudentProgram(item)}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-sm text-slate-500">{parseStudentYear(item.studentId)}</p>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black border ${STATUS_STYLES[status.key]}`}>
                      {status.emoji} {status.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {holdCount === 0 ? (
                      <span className="text-[10px] font-bold text-emerald-600">0</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-700 border border-red-100">
                        {holdCount}{deptHoldCount > 0 ? ` (${deptHoldCount} here)` : ''}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-[11px] text-slate-500 font-medium">
                      {item.lastUpdated ? new Date(item.lastUpdated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1 flex-wrap">
                      {actions.map((action) => (
                        <ActionButton
                          key={action}
                          action={action}
                          onClick={() => onAction(action === 'placeHold' ? 'hold' : action === 'editHold' ? 'editHold' : action === 'markResolved' ? 'markResolved' : action === 'approveResolution' ? 'approveResolution' : action === 'addNote' ? 'note' : action === 'viewHistory' ? 'history' : action, item)}
                        />
                      ))}
                    </div>
                  </td>
                </tr>
              );
            }) : (
              <tr>
                <td colSpan="11" className="px-6 py-16 text-center">
                  <p className="text-4xl mb-3">📋</p>
                  <p className="text-slate-500 font-medium">No students match your filters.</p>
                  <p className="text-slate-400 text-sm mt-1">All students are cleared by default until a hold is placed.</p>
                  <button
                    type="button"
                    onClick={() => { setSearchTerm(''); onStatusFilterChange?.('all'); onSearch?.(''); }}
                    className="mt-3 text-[#0033A0] text-sm font-bold hover:underline"
                  >
                    Reset filters
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {(totalPages > 1 || total > 0) && (
        <div className="p-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-slate-500 font-medium">
            Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 1} onClick={() => onPageChange?.(page - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-500 disabled:opacity-40 hover:bg-slate-50">
              ← Prev
            </button>
            <span className="text-xs font-bold text-slate-600">Page {page} / {totalPages || 1}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => onPageChange?.(page + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-500 disabled:opacity-40 hover:bg-slate-50">
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClearanceQueueTable;
