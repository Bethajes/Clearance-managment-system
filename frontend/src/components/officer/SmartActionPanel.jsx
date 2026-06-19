import { Lightbulb } from 'lucide-react';
import { HOLD_TYPE_LABELS, getHoldRecommendation } from './studentUtils';

const SmartActionPanel = ({ holds = [] }) => {
  const activeHolds = holds.filter((h) => h.isActive !== false);
  if (!activeHolds.length) return null;

  return (
    <section className="space-y-3">
      <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
        <Lightbulb className="w-4 h-4" /> Recommended Actions
      </h3>
      <div className="space-y-3">
        {activeHolds.map((hold) => (
          <div
            key={hold.id || hold.holdId}
            className="bg-amber-50 border border-amber-100 rounded-2xl p-4"
          >
            <div className="flex items-start gap-2">
              <span className="text-lg leading-none">
                {hold.holdType === 'UNRETURNED_BOOK' && '📚'}
                {hold.holdType === 'UNPAID_FEE' && '💰'}
                {hold.holdType === 'MISSING_DOCUMENT' && '📄'}
                {hold.holdType === 'EQUIPMENT_NOT_RETURNED' && '🔧'}
                {!['UNRETURNED_BOOK', 'UNPAID_FEE', 'MISSING_DOCUMENT', 'EQUIPMENT_NOT_RETURNED'].includes(hold.holdType) && '⚠️'}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-800">
                  {hold.departmentName || 'Office'} Hold
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {HOLD_TYPE_LABELS[hold.holdType] || hold.holdType}: {hold.reason}
                </p>
                {hold.resolutionStatus === 'PENDING_APPROVAL' ? (
                  <p className="text-xs font-semibold text-blue-700 mt-2">
                    🔵 Resolution submitted — review evidence and approve to restore clearance.
                  </p>
                ) : (
                  <p className="text-xs text-amber-800 mt-2">
                    <span className="font-bold">Recommendation:</span>{' '}
                    {getHoldRecommendation(hold)}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export default SmartActionPanel;
