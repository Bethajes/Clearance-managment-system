# Design Document — Exception-Based Clearance Management System

## Overview

The Exception-Based Clearance Management System replaces the old approval-centric workflow with a default-cleared model. Every student begins as fully cleared. Offices only interact with the system when a real problem exists — by placing a hold. A student's ClearanceStatus is derived solely from the count of their active holds: zero holds = FULLY_CLEARED; one or more holds = CLEARANCE_HOLDS_DETECTED.

The database schema already contains the `clearance_holds` table, `HoldType` enum, and `HoldSeverity` enum (added in migration `20260619000000`). The backend `holds.controller.js` and frontend components (`HoldModals`, `ClearanceQueueTable`, `OfficerClearanceQueue`, `OfficerActiveHolds`) are already partially implemented. This design governs what must be completed, corrected, and made consistent across the stack.

---

## Architecture

```
Browser (React + Tailwind)
      │
      │  REST + WebSocket (Socket.IO)
      ▼
Express app — backend/src/index.js
      │
      ├── /api/holds          ← holds.routes.js  ← holds.controller.js
      ├── /api/clearance      ← clearance.routes.js (existing, untouched)
      │
      └── pg pool ──► PostgreSQL (clearance_holds, clearance_departments, Student, Notification)

WebSocket (Socket.IO)
      └── emitHoldUpdate(studentId)
            ├── io.to(`clearance:<studentId>`).emit('clearance-update', payload)
            └── io.emit('clearance-update', payload)          ← guard dashboards
```

---

## Components and Interfaces

### Backend Routes (`holds.routes.js`)

| Method | Path | Roles | Controller |
|--------|------|-------|------------|
| GET | `/api/holds/student/:studentId` | STUDENT, all Officers, ADMIN, GUARD | `getStudentHolds` |
| POST | `/api/holds` | all Officers, ADMIN | `placeHold` |
| DELETE | `/api/holds/:holdId` | all Officers, ADMIN | `removeHold` |
| GET | `/api/holds/department/:deptId` | all Officers, ADMIN | `getDepartmentHoldsQueue` |
| GET | `/api/holds/active` | all Officers, ADMIN | `getActiveHolds` |

### Backend Controller (`holds.controller.js`)

Already implemented at `backend/src/controllers/holds.controller.js`. Changes needed:

1. `getDepartmentHoldsQueue` — ensure the `$idx` parameter interpolation for LIMIT/OFFSET is using `$` notation consistently (current code has a raw interpolation bug).
2. `placeHold` — verify officer is assigned to the department before placing (currently missing).
3. `getActiveHolds` — date filter range `Today` and `This Week` should be handled by accepting ISO date strings.

### Frontend Pages and Components

| File | Status | Change |
|------|--------|--------|
| `OfficerClearanceQueue.jsx` | Done | No Approve button — correct |
| `OfficerActiveHolds.jsx` | Done | Add `Status` column (officer name) |
| `ClearanceQueueTable.jsx` | Done | Already shows Place Hold / Remove Hold |
| `HoldModals.jsx` | Done | Matches spec fields exactly |
| `DashboardAnalytics.jsx` | Needs update | Must show 4 stats: Fully Cleared, Active Holds, High Severity, Holds Today |
| `StudentDetailDrawer.jsx` | Needs update | Show holds list, no Approve button |
| `GuardDashboard.jsx` | Partially done | Already reads `/api/holds/student/:id` and shows recommendations |

---

## Data Models

All tables exist in the database. Key tables used by this feature:

### `clearance_holds`
| Column | Type | Notes |
|--------|------|-------|
| `id` | TEXT (UUID) | PK |
| `studentId` | TEXT | FK → Student.id |
| `departmentId` | TEXT | FK → clearance_departments.id |
| `placedById` | TEXT | FK → User.id |
| `holdType` | HoldType enum | UNRETURNED_BOOK \| UNPAID_FEE \| MISSING_DOCUMENT \| EQUIPMENT_NOT_RETURNED \| PROPERTY_DAMAGE \| ACADEMIC_ISSUE \| OTHER |
| `severity` | HoldSeverity enum | LOW \| MEDIUM \| HIGH \| CRITICAL |
| `reason` | TEXT | Non-blank required |
| `expectedResolutionDate` | TIMESTAMP? | Optional |
| `isActive` | BOOLEAN | true = active hold |
| `resolvedAt` | TIMESTAMP? | Set when removed |
| `resolvedById` | TEXT? | FK → User.id |
| `resolutionNote` | TEXT? | Optional note on resolution |
| `createdAt` | TIMESTAMP | Auto |
| `updatedAt` | TIMESTAMP | Auto |

### ClearanceStatus computation (derived, not stored)

```sql
-- Compute status for a given studentId
SELECT
  COUNT(*) FILTER (WHERE "isActive" = true) AS "activeHoldsCount"
FROM clearance_holds
WHERE "studentId" = $1
-- If activeHoldsCount = 0 → FULLY_CLEARED
-- If activeHoldsCount > 0 → CLEARANCE_HOLDS_DETECTED
```

### WebSocket payload shape

```js
{
  studentId: string,
  activeHolds: number,        // integer count of active holds
  isFullyCleared: boolean,
  status: 'FULLY_CLEARED' | 'CLEARANCE_HOLDS_DETECTED',
  message: string             // human-readable status message
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Property 1: Default cleared — no holds means fully cleared
*For any* student with zero active holds, the ClearanceStatus returned by `getStudentHolds` should be FULLY_CLEARED and `isFullyCleared` should be true.
**Validates: Requirements 1.2**

Property 2: Hold detection — active hold triggers CLEARANCE_HOLDS_DETECTED
*For any* student who has at least one active hold, the ClearanceStatus returned by `getStudentHolds` should be CLEARANCE_HOLDS_DETECTED and `isFullyCleared` should be false.
**Validates: Requirements 1.3**

Property 3: Place then remove hold is a round trip
*For any* student, placing a hold and then immediately removing it should result in the student being fully cleared (same status as before the hold was placed), assuming no other holds existed.
**Validates: Requirements 1.4, 4.2**

Property 4: Place hold requires non-blank reason
*For any* place-hold request where the `reason` field is absent or composed entirely of whitespace, the system should return HTTP 400 and leave the student's hold list unchanged.
**Validates: Requirements 3.2**

Property 5: Remove hold idempotent guard
*For any* ClearanceHold where `isActive` is already false, calling remove hold should return HTTP 409 and leave the record unchanged.
**Validates: Requirements 4.6**

Property 6: Hold count drives clearance status
*For any* student, the `isFullyCleared` boolean in the API response should equal (`activeHoldsCount === 0`). This must hold for all values of `activeHoldsCount` from 0 to N.
**Validates: Requirements 1.2, 1.3, 1.4**

Property 7: Active holds list ordering
*For any* call to `getActiveHolds`, the returned list should be ordered such that CRITICAL severity holds appear before HIGH, HIGH before MEDIUM, and MEDIUM before LOW.
**Validates: Requirements 7.3**

Property 8: WebSocket payload completeness
*For any* hold placement or removal event, the emitted WebSocket payload should contain all required fields: `studentId`, `activeHolds`, `isFullyCleared`, `status`, and `message`.
**Validates: Requirements 9.3**

---

## Error Handling

All controller functions return a consistent error shape:

```json
{ "message": "Human-readable description" }
```

HTTP status codes:
- `400` — validation failure (blank reason, invalid holdType/severity)
- `401` — missing or invalid JWT (handled by `protect` middleware)
- `403` — insufficient role or not assigned to the department
- `404` — student, hold, or department not found
- `409` — hold already resolved (idempotent guard)
- `500` — unexpected server error (logged server-side)

---

## Testing Strategy

### Property-Based Testing

Library: **fast-check** (already in `backend/package.json` as `fast-check`)

Each property-based test:
- Runs a minimum of 100 iterations
- Is tagged with the comment: `// Feature: clearance-management, Property N: <property text>`
- Lives in `backend/src/tests/clearance.property.test.js`

Generators:
- Arbitrary student IDs (strings matching the AASTU format)
- Arbitrary hold type values from the enum set
- Arbitrary severity values from the enum set
- Arbitrary reason strings including whitespace-only strings
- Arbitrary `activeHoldsCount` values in the range [0, 20]

### Unit Tests

Unit tests live in `backend/src/tests/clearance.property.test.js` alongside property tests, and cover:
- HTTP 400 for blank reason
- HTTP 409 for already-resolved hold
- HTTP 403 for officer not assigned to department
- HTTP 404 for unknown student / hold / department
- Correct `isFullyCleared` derivation from `activeHoldsCount`

### Dual Testing Rationale

Unit tests lock down specific error paths with exact inputs. Property tests verify that the clearance status invariant (`isFullyCleared === (activeHoldsCount === 0)`) holds across all counts, not just the ones we thought to test by hand. Together they give high confidence in the correctness of the status engine.
