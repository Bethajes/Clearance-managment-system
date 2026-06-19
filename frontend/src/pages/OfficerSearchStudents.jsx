import { useState } from 'react';
import API from '../api/axios';
import OfficerLayout from '../components/officer/OfficerLayout';
import { Search, User, Building2, CheckCircle2, AlertCircle, Eye } from 'lucide-react';

export default function OfficerSearchStudents() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [studentDetail, setStudentDetail] = useState(null);
  const [holdsDetail, setHoldsDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    setStudentDetail(null);
    setHoldsDetail(null);
    setSearched(true);
    try {
      const res = await API.get(`/clearance/students/search?q=${encodeURIComponent(query.trim())}`);
      setResults(res.data.students || res.data.results || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Search failed.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleViewStudent = async (studentId) => {
    setDetailLoading(true);
    setStudentDetail(null);
    setHoldsDetail(null);
    try {
      const res = await API.get(`/holds/student/${encodeURIComponent(studentId)}`);
      setHoldsDetail(res.data);
      setStudentDetail({ id: studentId });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load student details.');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <OfficerLayout officeName="STUDENT SEARCH">
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">Search Students</h1>
          <p className="text-slate-500 font-medium mt-1">Look up any student by name, ID, or email to view their clearance status.</p>
        </div>

        {/* Search Box */}
        <form onSubmit={handleSearch} className="flex gap-3">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search by name, student ID, or email…"
              className="w-full pl-12 pr-4 py-3.5 bg-white border border-slate-200 rounded-2xl text-sm focus:ring-2 focus:ring-[#0033A0]/10 outline-none shadow-sm"
              autoFocus
            />
          </div>
          <button type="submit" disabled={loading}
            className="px-6 py-3.5 bg-[#0033A0] text-white rounded-2xl text-sm font-bold hover:bg-blue-800 transition-all shadow-md disabled:opacity-60">
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        {error && <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-sm font-bold border border-red-100">{error}</div>}

        {/* Results */}
        {searched && !loading && (
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-4">
              <h3 className="text-lg font-bold text-slate-800">Results</h3>
              <span className="bg-slate-100 text-slate-500 text-xs font-bold px-2.5 py-1 rounded-full">
                {results.length} found
              </span>
            </div>
            {results.length === 0 ? (
              <div className="p-16 text-center">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Search className="w-8 h-8 text-slate-300" />
                </div>
                <p className="text-slate-500 font-semibold">No students found for "{query}"</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {results.map((student, i) => (
                  <div key={student.id || i} className="px-6 py-4 flex items-center justify-between hover:bg-slate-50/50 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-[#0033A0]/5 flex items-center justify-center text-[#0033A0] font-bold border border-[#0033A0]/10">
                        {student.name?.charAt(0)}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800">{student.name}</p>
                        <div className="flex items-center gap-3 mt-0.5">
                          <span className="text-[10px] text-slate-400 font-mono">{student.id}</span>
                          {student.department && (
                            <span className="text-[10px] text-slate-400 flex items-center gap-1">
                              <Building2 className="w-3 h-3" />{student.department}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button onClick={() => handleViewStudent(student.id)}
                      className="flex items-center gap-2 px-4 py-2 bg-[#0033A0]/5 text-[#0033A0] rounded-xl text-xs font-bold hover:bg-[#0033A0]/10 transition-all border border-[#0033A0]/10">
                      <Eye className="w-3.5 h-3.5" /> View Clearance
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Student Detail */}
        {detailLoading && (
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-16 text-center text-slate-400">
            Loading clearance status…
          </div>
        )}
        {holdsDetail && (
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-800">Clearance Status</h3>
              {holdsDetail.isFullyCleared ? (
                <span className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-bold border border-emerald-100">
                  <CheckCircle2 className="w-4 h-4" /> 🟢 Fully Cleared
                </span>
              ) : (
                <span className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-700 rounded-xl text-sm font-bold border border-red-100">
                  <AlertCircle className="w-4 h-4" /> 🔴 {holdsDetail.activeHoldsCount} Active Hold{holdsDetail.activeHoldsCount !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            {holdsDetail.activeHolds?.length > 0 && (
              <div className="space-y-3">
                {holdsDetail.activeHolds.map(hold => (
                  <div key={hold.id} className="p-4 rounded-2xl bg-red-50 border border-red-100">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-bold text-red-800">{hold.departmentName}</span>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-700">{hold.severity}</span>
                    </div>
                    <p className="text-xs text-red-700">{hold.reason}</p>
                  </div>
                ))}
              </div>
            )}
            {holdsDetail.isFullyCleared && (
              <div className="p-6 bg-emerald-50 rounded-2xl border border-emerald-100 text-center">
                <p className="text-emerald-700 font-semibold text-sm">No active holds — this student is fully cleared.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </OfficerLayout>
  );
}
