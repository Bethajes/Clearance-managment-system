# Design Document — Clearance Management System

## Overview

The Clearance Management System is a set of Express.js REST API endpoints mounted at `/api/clearance`. It allows students to initiate and track academic clearance requests, department officers to process their approval queues, and admins to manage departments, reset requests, and view analytics. The implementation follows the existing project conventions: raw SQL via the `pool` from `backend/src/lib/db.js`, JWT auth via `protect` and `allowRoles` from `backend/src/middleware/auth.middleware.js`, and ES module syntax throughout.

---

## Architecture

```
frontend (React)
      │
      ▼
Express app (backend/src/index.js)
      │
      ├── /api/clearance  ◄── clearance.routes.js
      │         │
      │         ▼
      │   clearance.controller.js
      │         │
      │         ▼
      │     pool (pg) ──► PostgreSQL
      │
      └── existing routes (auth, laptops, gate, …)
```

All clearance logic lives in two new files:
- `backend/src/routes/clearance.routes.js`
- `backend/src/controllers/clearance.controller.js`

The route file is registered in `backend/src/index.js` as `app.use('/api/clearance', clearanceRoutes)`.

---

## Components and Interfaces

### Routes (`clearance.routes.js`)

| Method | Path | Roles | Controller function |
|--------|------|-------|---------------------|
| POST | `/initiate` | STUDENT | `initiateRequest` |
| GET | `/status/:studentId` | STUDENT, all Officers, ADMIN | `getStatus` |
| GET | `/department/:deptId/queue` | all Officers, ADMIN | `getDepartmentQueue` |
| POST | `/approve/:approvalId` | all Officers, ADMIN | `approveRequest` |
| POST | `/reject/:approvalId` | all Officers, ADMIN | `rejectRequest` |
| POST | `/reset/:requestId` | ADMIN | `resetRequest` |
| GET | `/departments` | ADMIN | `listDepartments` |
| POST | `/departments` | ADMIN | `createDepartment` |
| PATCH | `/departments/:deptId` | ADMIN | `updateDepartment` |
| POST | `/departments/:deptId/assign` | ADMIN | `assignOfficer` |
| DELETE | `/departments/:deptId/assign/:userId` | ADMIN | `unassignOfficer` |
| GET | `/analytics` | ADMIN | `getAnalytics` |

Officer roles constant (used in `allowRoles`):
```js
const OFFICER_ROLES = [
  'LIBRARY_OFFICER', 'FINANCE_OFFICER', 'DORM_OFFICER',
  'REGISTRAR_OFFICER', 'DEPARTMENT_OFFICER', 'LAPTOP_SECURITY_OFFICER', 'ADMIN'
]
```

### Controller (`clearance.controller.js`)

Each exported function follows the pattern:
```js
export const fnName = async (req, res) => {
  const client = await pool.connect()  // for multi-step writes
  try {
    await client.query('BEGIN')
    // ... SQL queries ...
    await client.query('COMMIT')
    res.json({ ... })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('CLEARANCE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  } finally {
    client.release()
  }
}
```

Read-only endpoints use `pool.query` directly (no transaction needed).

---

## Data Models

All tables already exist in the Prisma schema. The controller uses raw SQL with the quoted Prisma-generated table names.

### Key tables and columns used

**`clearance_requests`**
- `id`, `studentId`, `requestedById`, `requestedAt`, `status`, `blocked`, `blockedByLaptopId`, `academicYear`, `semester`, `requestType`

**`clearance_approvals`**
- `id`, `requestId`, `departmentId`, `approverId`, `status`, `comment`, `actedAt`, `autoApproved`

**`clearance_departments`**
- `id`, `code`, `name`, `description`, `isActive`, `orderIndex`, `createdAt`

**`department_assignments`**
- `id`, `departmentId`, `userId`, `isApprover`, `assignedAt`

**`clearance_audit_logs`**
- `id`, `requestId`, `action`, `performedById`, `meta`, `createdAt`

**`Notification`**
- `id`, `type`, `title`, `body`, `isRead`, `createdAt`, `clearanceRequestId`, `studentId`

### progressPercentage computation

```sql
ROUND(
  100.0 * COUNT(*) FILTER (WHERE ca.status IN ('APPROVED','SKIPPED'))
  / NULLIF(COUNT(*), 0)
)
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Property 1: Initiation creates one approval per active department
*For any* student and any set of active ClearanceDepartments, calling `initiateRequest` should result in exactly one ClearanceApproval record per active department linked to the new ClearanceRequest.
**Validates: Requirements 1.1**

Property 2: No duplicate active requests per requestType
*For any* student who already has an active (PENDING or PARTIALLY_CLEARED) ClearanceRequest of a given requestType, calling `initiateRequest` with the same requestType should return HTTP 409 and leave the database unchanged.
**Validates: Requirements 1.2**

Property 3: 24-hour cooldown after rejection
*For any* student whose most recent ClearanceRequest of a given requestType was REJECTED within the last 24 hours, calling `initiateRequest` with the same requestType should return HTTP 429.
**Validates: Requirements 1.3**

Property 4: Laptop block propagation
*For any* student who owns at least one laptop with `securityStatus` LOST or STOLEN, calling `initiateRequest` should produce a ClearanceRequest with `blocked = true` and a non-null `blockedByLaptopId`.
**Validates: Requirements 1.4**

Property 5: Approval status transition to CLEARED
*For any* ClearanceRequest where every ClearanceApproval has status APPROVED or SKIPPED after an approve action, the ClearanceRequest status should be CLEARED.
**Validates: Requirements 4.2**

Property 6: Approval status transition to PARTIALLY_CLEARED
*For any* ClearanceRequest where at least one ClearanceApproval is APPROVED and at least one remains PENDING after an approve action, the ClearanceRequest status should be PARTIALLY_CLEARED.
**Validates: Requirements 4.3**

Property 7: Rejection requires non-blank comment
*For any* rejection request where the `comment` field is absent or composed entirely of whitespace, the system should return HTTP 400 and leave the ClearanceApproval unchanged.
**Validates: Requirements 5.2**

Property 8: Idempotent guard on already-acted approvals
*For any* ClearanceApproval already in APPROVED or REJECTED state, calling either approve or reject should return HTTP 409 and leave the record unchanged.
**Validates: Requirements 4.6, 5.6**

Property 9: progressPercentage bounds
*For any* ClearanceRequest, the computed `progressPercentage` should be an integer in the range [0, 100] inclusive.
**Validates: Requirements 2.1**

Property 10: Reset restores rejected approvals to PENDING
*For any* ClearanceRequest in REJECTED status, calling `resetRequest` should set all REJECTED ClearanceApproval records back to PENDING and update the request status to PENDING or PARTIALLY_CLEARED (never REJECTED).
**Validates: Requirements 6.1**

---

## Error Handling

All controller functions follow a consistent error response shape:

```json
{ "message": "Human-readable description" }
```

HTTP status codes used:
- `400` — validation failure (missing/blank fields, invalid state)
- `401` — missing or invalid JWT (handled by `protect` middleware)
- `403` — insufficient role or department assignment
- `404` — resource not found
- `409` — conflict (duplicate active request, already-acted approval)
- `429` — cooldown period active
- `500` — unexpected server error (logs full error server-side)

Database errors are caught in the `catch` block; unique constraint violations (`err.code === '23505'`) are mapped to 409 where appropriate.

---

## Testing Strategy

### Property-Based Testing

Library: **fast-check** (`npm install --save-dev fast-check`)

Each property-based test runs a minimum of 100 iterations. Tests are tagged with the property they implement using the format:

```
// Feature: clearance-management, Property N: <property text>
```

Each correctness property from the design document maps to exactly one property-based test in `backend/src/tests/clearance.property.test.js`.

Generators will produce:
- Arbitrary student user objects with valid UUIDs
- Arbitrary sets of active ClearanceDepartments (1–6 departments)
- Arbitrary ClearanceApproval status combinations
- Arbitrary comment strings including whitespace-only strings

### Unit Tests

Unit tests live in `backend/src/tests/clearance.unit.test.js` and cover:
- Specific HTTP status codes for each error path
- The `progressPercentage` computation helper
- The cooldown time calculation helper
- Notification record creation on approve/reject

### Integration Points

- The `protect` middleware is tested by existing `auth.property.test.js`; clearance tests assume a valid decoded JWT is present on `req.user`
- Database state is set up and torn down per test using `BEGIN`/`ROLLBACK` transactions to keep tests isolated
