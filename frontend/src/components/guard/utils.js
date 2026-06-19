import {
  AlertTriangle,
  CheckCircle2,
  Shield,
  XCircle,
} from 'lucide-react'

export function formatTime(value) {
  if (!value) return 'Not recorded'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function getStudentId(record) {
  return record?.student_id || record?.studentId || ''
}

export function deriveClearance(record, clearance) {
  if (record?.clearanceStatus) {
    const cs = record.clearanceStatus
    return {
      isFullyCleared: cs.isFullyCleared,
      activeHoldsCount: cs.activeHoldsCount || 0,
      hasCriticalHold: cs.hasCriticalHold || false,
      hasPendingApproval: cs.hasPendingApproval || false,
      holds: (cs.holds || []).map((h) => ({
        ...h,
        holdType: h.holdType,
      })),
      source: 'live',
      message: cs.message,
    }
  }

  if (clearance && clearance.status !== undefined) {
    const active = clearance.activeHolds || []
    return {
      isFullyCleared: clearance.isFullyCleared,
      activeHoldsCount: clearance.activeHoldsCount || active.length,
      hasCriticalHold: active.some((h) => h.severity === 'CRITICAL'),
      hasPendingApproval: clearance.hasPendingApproval || active.some((h) => h.resolutionStatus === 'PENDING_APPROVAL'),
      holds: active.map((h) => ({
        office: h.departmentName,
        departmentName: h.departmentName,
        departmentCode: h.departmentCode,
        holdType: h.holdType,
        reason: h.reason,
        severity: h.severity,
        resolutionStatus: h.resolutionStatus,
      })),
      source: 'live',
      message: clearance.message,
    }
  }

  if (!record) {
    return {
      isFullyCleared: true,
      activeHoldsCount: 0,
      hasCriticalHold: false,
      holds: [],
      source: 'preview',
      message: 'Search or scan to load live clearance data.',
    }
  }

  return {
    isFullyCleared: true,
    activeHoldsCount: 0,
    hasCriticalHold: false,
    holds: [],
    source: 'unavailable',
    message: 'Live clearance record unavailable.',
  }
}

export function getRecommendation(record, clearanceState) {
  if (!record) {
    return {
      tone: 'review',
      Icon: Shield,
      title: 'READY FOR VERIFICATION',
      detail: 'Scan a QR code, enter a student ID, laptop serial, or guest name.',
    }
  }

  if (record.type === 'guest') {
    if (record.verification_status === 'BLOCKED') {
      return { tone: 'deny', Icon: XCircle, title: 'DENY ACCESS', detail: 'Guest pass is blocked.' }
    }
    return {
      tone: 'approve',
      Icon: CheckCircle2,
      title: 'APPROVE ACCESS',
      detail: 'Guest identity and pass are available for gate action.',
    }
  }

  if (record.verification_status === 'BLOCKED') {
    return {
      tone: 'deny',
      Icon: XCircle,
      title: 'DENY EXIT',
      detail: 'Laptop is blocked or marked for security review.',
    }
  }

  if (record.verification_status !== 'VERIFIED') {
    return {
      tone: 'review',
      Icon: AlertTriangle,
      title: 'REVIEW REQUIRED',
      detail: 'Laptop must be verified before entry or exit.',
    }
  }

  if (clearanceState.isFullyCleared) {
    return {
      tone: 'approve',
      Icon: CheckCircle2,
      title: 'APPROVE EXIT',
      detail: 'Laptop verified and student fully cleared.',
    }
  }

  if (clearanceState.hasCriticalHold) {
    return {
      tone: 'deny',
      Icon: XCircle,
      title: 'DENY EXIT',
      detail: 'Serious clearance hold detected. Do not authorize exit.',
    }
  }

  if (clearanceState.hasPendingApproval) {
    return {
      tone: 'review',
      Icon: AlertTriangle,
      title: 'HOLD RESOLVED — WAITING CONFIRMATION',
      detail: 'Hold resolved but awaiting department confirmation. Review before exit.',
    }
  }

  const holdCount = clearanceState.activeHoldsCount || 0
  return {
    tone: 'review',
    Icon: AlertTriangle,
    title: 'REVIEW REQUIRED',
    detail: `Laptop verified but student has ${holdCount} pending obligation${holdCount !== 1 ? 's' : ''}.`,
  }
}

export function buildRecentRows(logs) {
  if (!logs.length) return []

  return logs.slice(0, 8).map((log) => {
    const isGuest = log.type === 'guest'
    const student = isGuest ? log.guest_name : log.student_id || log.owner_name
    const action = log.action === 'ENTRY' ? 'Entry Scan' : log.action === 'EXIT' ? 'Exit Scan' : 'Scan'
    const blocked = log.verification_status === 'BLOCKED'
    const clearance = isGuest ? 'Guest Pass' : blocked ? 'Blocked Device' : 'Gate Log'
    const result =
      log.action === 'ENTRY'
        ? 'Allowed Entry'
        : log.action === 'EXIT'
          ? 'Allowed Exit'
          : 'Recorded'

    return {
      id: log.id,
      time: formatTime(log.scanned_at),
      student: student || 'Unknown',
      action,
      clearance,
      result,
    }
  })
}

export function mapNotificationTone(type, isFullyCleared) {
  if (type === 'HOLD_PLACED' || type === 'LAPTOP_BLOCKED' || type === 'CLEARANCE_HOLD') return 'danger'
  if (type === 'HOLD_REMOVED' || type === 'CLEARANCE_HOLD_REMOVED' || isFullyCleared) return 'success'
  return 'warning'
}

export function mapApiNotification(n) {
  const tone =
    n.type === 'LAPTOP_BLOCKED' || n.type === 'CLEARANCE_HOLD'
      ? 'danger'
      : n.type === 'CLEARANCE_HOLD_REMOVED'
        ? 'success'
        : 'warning'
  return {
    id: n.id,
    tone,
    title: n.title,
    body: n.body,
    createdAt: n.createdAt,
  }
}

export function formatHoldType(holdType) {
  if (!holdType) return ''
  return holdType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function findHoldForDepartment(holds, deptCode) {
  return (holds || []).find((h) => {
    const code = (h.departmentCode || h.office || h.departmentName || '').toUpperCase()
    return code.includes(deptCode) || deptCode.includes(code.replace(/\s/g, '_'))
  })
}

export function statusLabel(status) {
  switch (status) {
    case 'VERIFIED':
      return 'Verified'
    case 'BLOCKED':
      return 'Blocked'
    default:
      return 'Pending'
  }
}
