/** Derive academic year label from AASTU student ID (e.g. ETS023/15 → Year 15) */
export function parseStudentYear(studentId) {
  if (!studentId) return '—';
  const match = String(studentId).match(/\/(\d{2})$/);
  if (!match) return '—';
  return `Year 20${match[1]}`;
}

/** Derive program label from department or ID prefix */
export function parseStudentProgram(student) {
  if (student?.program) return student.program;
  if (student?.department) return student.department;
  const prefix = String(student?.studentId || '').match(/^([A-Z]+)/)?.[1];
  const PROGRAM_MAP = {
    ETS: 'Electrical & Computer Engineering',
    COT: 'Construction Technology',
    ARC: 'Architecture',
    URP: 'Urban Planning',
  };
  return PROGRAM_MAP[prefix] || student?.department || '—';
}

export const STATUS_STYLES = {
  CLEARED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  ON_HOLD: 'bg-red-50 text-red-700 border-red-100',
  UNDER_REVIEW: 'bg-amber-50 text-amber-700 border-amber-100',
  RESOLVED_WAITING: 'bg-blue-50 text-blue-700 border-blue-100',
  ESCALATED: 'bg-slate-800 text-white border-slate-700',
};

export const STATUS_MAP = {
  CLEARED: { key: 'CLEARED', label: 'Cleared', emoji: '🟢', color: 'emerald' },
  ON_HOLD: { key: 'ON_HOLD', label: 'On Hold', emoji: '🔴', color: 'red' },
  UNDER_REVIEW: { key: 'UNDER_REVIEW', label: 'Hold Pending Review', emoji: '🟡', color: 'amber' },
  RESOLVED_WAITING: { key: 'RESOLVED_WAITING', label: 'Resolved Waiting Approval', emoji: '🔵', color: 'blue' },
  ESCALATED: { key: 'ESCALATED', label: 'Escalated', emoji: '⚫', color: 'slate' },
};

/** Map global hold state to operational status badge */
export function deriveClearanceStatus(activeHoldsCount = 0, holds = [], statusKey = null) {
  if (statusKey && STATUS_MAP[statusKey]) return STATUS_MAP[statusKey];
  if (activeHoldsCount === 0) return STATUS_MAP.CLEARED;
  const active = (holds || []).filter((h) => h.isActive !== false);
  if (active.some((h) => h.resolutionStatus === 'PENDING_APPROVAL')) return STATUS_MAP.RESOLVED_WAITING;
  const severities = active.map((h) => h.severity);
  if (severities.includes('CRITICAL')) return STATUS_MAP.ESCALATED;
  if (severities.includes('HIGH')) return STATUS_MAP.ON_HOLD;
  return STATUS_MAP.UNDER_REVIEW;
}

export const HOLD_TYPE_LABELS = {
  UNRETURNED_BOOK: 'Unreturned Book',
  UNPAID_FEE: 'Unpaid Fee',
  MISSING_DOCUMENT: 'Missing Document',
  EQUIPMENT_NOT_RETURNED: 'Equipment Not Returned',
  PROPERTY_DAMAGE: 'Property Damage',
  ACADEMIC_ISSUE: 'Academic Issue',
  ICT_ASSET_ISSUE: 'ICT Asset Issue',
  OTHER: 'Other',
};

/** Smart action recommendations per hold type */
export const HOLD_RECOMMENDATIONS = {
  UNRETURNED_BOOK: 'Request student to return the book to the library.',
  UNPAID_FEE: 'Verify payment receipt or fee clearance from finance.',
  MISSING_DOCUMENT: 'Request student to submit the required document.',
  EQUIPMENT_NOT_RETURNED: 'Confirm equipment has been returned to the department.',
  PROPERTY_DAMAGE: 'Review damage report and confirm restitution.',
  ACADEMIC_ISSUE: 'Verify academic standing with the department advisor.',
  ICT_ASSET_ISSUE: 'Confirm laptop/asset registration with ICT office.',
  OTHER: 'Contact the student to resolve the outstanding obligation.',
};

export function getHoldRecommendation(hold) {
  const type = hold?.holdType || 'OTHER';
  return HOLD_RECOMMENDATIONS[type] || HOLD_RECOMMENDATIONS.OTHER;
}

/** Determine which row actions are available for a student */
export function getStudentActions(student) {
  const deptHolds = (student?.holds || []).filter((h) => h.isActive !== false);
  const deptHoldCount = parseInt(student?.deptHoldsCount ?? deptHolds.length, 10);
  const deptPendingCount = parseInt(student?.deptPendingCount ?? 0, 10);
  const hasPending = deptPendingCount > 0 || deptHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL');
  const hasActiveUnresolved = deptHolds.some(
    (h) => h.isActive !== false && h.resolutionStatus !== 'PENDING_APPROVAL'
  );

  const actions = ['view'];

  if (hasPending) {
    actions.push('approveResolution', 'removeHold', 'viewHistory', 'addNote');
  } else if (deptHoldCount > 0 && hasActiveUnresolved) {
    actions.push('editHold', 'markResolved', 'removeHold', 'addNote', 'viewHistory');
  } else if (deptHoldCount > 0) {
    actions.push('removeHold', 'addNote', 'viewHistory');
  } else {
    actions.push('placeHold', 'addNote');
  }

  return [...new Set(actions)];
}

export const DEPT_CLEARANCE_LABELS = {
  CLEARED: { emoji: '🟢', label: 'Cleared' },
  HOLD: { emoji: '🔴', label: 'Hold' },
  RESOLVED_WAITING: { emoji: '🔵', label: 'Resolved Waiting Approval' },
  APPROVED: { emoji: '🟢', label: 'Cleared' },
};
