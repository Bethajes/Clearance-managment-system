import { useState, useMemo } from 'react';
import { 
  Search, 
  Filter, 
  ChevronDown, 
  MoreHorizontal, 
  Eye, 
  PauseCircle, 
  PlayCircle, 
  History,
  ArrowUpDown,
  AlertTriangle
} from 'lucide-react';

const SEVERITY_COLORS = {
  LOW: 'bg-blue-50 text-blue-600 border-blue-100',
  MEDIUM: 'bg-amber-50 text-amber-600 border-amber-100',
  HIGH: 'bg-orange-50 text-orange-600 border-orange-100',
  CRITICAL: 'bg-rose-50 text-rose-600 border-rose-100',
};

const STATUS_COLORS = {
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  HOLD: 'bg-amber-50 text-amber-700 border-amber-100',
  RESOLVED: 'bg-blue-50 text-blue-700 border-blue-100',
  PENDING: 'bg-slate-50 text-slate-600 border-slate-100',
};

const ClearanceQueueTable = ({ data = [], onAction }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortConfig, setSortConfig] = useState({ key: 'requestedAt', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const filteredData = useMemo(() => {
    let result = [...data];

    // Search filter
    if (searchTerm) {
      result = result.filter(item => 
        item.studentName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.studentId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.department?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Status filter
    if (statusFilter !== 'ALL') {
      result = result.filter(item => item.status === statusFilter);
    }

    // Sort
    result.sort((a, b) => {
      if (a[sortConfig.key] < b[sortConfig.key]) return sortConfig.direction === 'asc' ? -1 : 1;
      if (a[sortConfig.key] > b[sortConfig.key]) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [data, searchTerm, statusFilter, sortConfig]);

  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredData.slice(start, start + itemsPerPage);
  }, [filteredData, currentPage]);

  const totalPages = Math.ceil(filteredData.length / itemsPerPage);

  const handleSort = (key) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
      {/* Table Header / Filters */}
      <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <h3 className="text-lg font-bold text-slate-800">Clearance Queue</h3>
          <span className="bg-slate-100 text-slate-500 text-xs font-bold px-2.5 py-1 rounded-full">
            {filteredData.length} Students
          </span>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search students..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0033A0]/10 w-full md:w-64 outline-none"
            />
          </div>
          
          <select 
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-50 border-none text-sm font-medium text-slate-600 px-4 py-2 rounded-xl outline-none ring-1 ring-slate-100 focus:ring-2 focus:ring-[#0033A0]/10"
          >
            <option value="ALL">All Status</option>
            <option value="APPROVED">Approved</option>
            <option value="HOLD">On Hold</option>
            <option value="RESOLVED">Resolved</option>
          </select>

          <button className="flex items-center gap-2 px-4 py-2 bg-slate-50 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors border border-slate-100">
            <Filter className="w-4 h-4" />
            More Filters
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/50 border-b border-slate-100">
              <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                <button onClick={() => handleSort('studentName')} className="flex items-center gap-1 hover:text-slate-600 transition-colors">
                  Student <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Department</th>
              <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Issue Type</th>
              <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Status</th>
              <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Severity</th>
              <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                <button onClick={() => handleSort('updatedAt')} className="flex items-center gap-1 hover:text-slate-600 transition-colors">
                  Last Updated <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {paginatedData.length > 0 ? (
              paginatedData.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-[#0033A0] font-bold border border-slate-200">
                        {item.studentName?.charAt(0)}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800 leading-none">{item.studentName}</p>
                        <p className="text-[11px] text-slate-500 mt-1 font-mono">{item.studentId}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-sm text-slate-600 font-medium">{item.department}</p>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-sm text-slate-600">{item.issueType || 'None'}</p>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_COLORS[item.status || 'PENDING']}`}>
                      {item.status || 'PENDING'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center">
                    {item.severity ? (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${SEVERITY_COLORS[item.severity]}`}>
                        {item.severity === 'CRITICAL' && <AlertTriangle className="w-3 h-3" />}
                        {item.severity}
                      </span>
                    ) : (
                      <span className="text-slate-300 text-[10px] font-bold">—</span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-[11px] text-slate-500 font-medium">
                      {new Date(item.updatedAt || item.requestedAt).toLocaleDateString()}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {new Date(item.updatedAt || item.requestedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button 
                        onClick={() => onAction('view', item)}
                        className="p-2 text-slate-400 hover:text-[#0033A0] hover:bg-blue-50 rounded-lg transition-all"
                        title="View Details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {item.status === 'HOLD' ? (
                        <button 
                          onClick={() => onAction('resolve', item)}
                          className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                          title="Resolve Hold"
                        >
                          <PlayCircle className="w-4 h-4" />
                        </button>
                      ) : (
                        <button 
                          onClick={() => onAction('hold', item)}
                          className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-all"
                          title="Place Hold"
                        >
                          <PauseCircle className="w-4 h-4" />
                        </button>
                      )}
                      <button 
                        onClick={() => onAction('history', item)}
                        className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all"
                        title="View History"
                      >
                        <History className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="7" className="px-6 py-20 text-center">
                  <div className="flex flex-col items-center justify-center">
                    <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                      <Search className="w-8 h-8 text-slate-300" />
                    </div>
                    <p className="text-slate-500 font-medium">No students found matching your criteria.</p>
                    <button 
                      onClick={() => { setSearchTerm(''); setStatusFilter('ALL'); }}
                      className="mt-2 text-[#0033A0] text-sm font-bold hover:underline"
                    >
                      Clear all filters
                    </button>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="p-6 border-t border-slate-100 flex items-center justify-between">
          <p className="text-xs text-slate-500 font-medium">
            Showing <span className="text-slate-800">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="text-slate-800">{Math.min(currentPage * itemsPerPage, filteredData.length)}</span> of <span className="text-slate-800">{filteredData.length}</span> students
          </p>
          <div className="flex items-center gap-2">
            <button 
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => prev - 1)}
              className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-50 disabled:hover:bg-transparent transition-all"
            >
              <ChevronDown className="w-4 h-4 rotate-90" />
            </button>
            {[...Array(totalPages)].map((_, i) => (
              <button 
                key={i + 1}
                onClick={() => setCurrentPage(i + 1)}
                className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${
                  currentPage === i + 1 
                    ? 'bg-[#0033A0] text-white shadow-lg shadow-blue-600/20' 
                    : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                {i + 1}
              </button>
            ))}
            <button 
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(prev => prev + 1)}
              className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-50 disabled:hover:bg-transparent transition-all"
            >
              <ChevronDown className="w-4 h-4 -rotate-90" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClearanceQueueTable;
