# Requirements Document

## Introduction

The Clearance Management System enables AASTU students to initiate and track academic clearance requests through multiple departments (Library, Finance, Dormitory, Registrar, Department, and Laptop Security). Officers assigned to each department review their paginated, filterable queue and approve or reject individual clearance approvals. The system enforces role-based access so only authorized officers can act on their department's queue, and only students can initiate clearance. Admins can manage departments, assign officers, reset rejected requests, and view analytics. The backend is an Express.js API that integrates with the existing JWT authentication middleware and PostgreSQL database via the existing `pool` query pattern.

## Glossary

- **ClearanceRequest**: A record representing a student's overall clearance application, with a lifecycle status (PENDING, PARTIALLY_CLEARED, CLEARED, BLOCKED, REJECTED).
- **ClearanceApproval**: A per-department approval record linked to a ClearanceRequest, with status PENDING, APPROVED, REJECTED, or SKIPPED.
- **ClearanceDepartment**: A configured department that participates in the clearance workflow (e.g., LIBRARY, FINANCE, DORM, REGISTRAR, DEPARTMENT, LAPTOP_SECURITY).
- **DepartmentAssignment**: A record linking a User (officer) to a ClearanceDepartment, granting them approval authority.
- **ClearanceAuditLog**: An immutable log entry recording every state change on a ClearanceRequest.
- **Officer**: A User whose role is one of LIBRARY_OFFICER, FINANCE_OFFICER, DORM_OFFICER, REGISTRAR_OFFICER, DEPARTMENT_OFFICER, or LAPTOP_SECURITY_OFFICER.
- **Student**: A User with role STUDENT who initiates clearance requests.
- **JWT**: JSON Web Token used for stateless authentication, verified by the existing `protect` middleware.
- **Role**: The `role` field on a User record, one of the values defined in the `Role` enum in the Prisma schema.
- **Pool**: The existing `pg` connection pool exported from `backend/src/lib/db.js`, used for all raw SQL queries.
- **academicYear**: A string in the format "YYYY/YYYY" representing the academic year of the clearance request.
- **requestType**: A string indicating the reason for clearance: GRADUATION, WITHDRAWAL, or TRANSFER.
- **progressPercentage**: An integer 0–100 representing the ratio of APPROVED or SKIPPED approvals to total approvals for a ClearanceRequest.
- **cooldownPeriod**: A 24-hour window after a ClearanceRequest is REJECTED during which the same student cannot initiate a new request of the same requestType.

---

## Requirements

### Requirement 1

**User Story:** As a student, I want to initiate a clearance request, so that I can begin the official clearance process for graduation, withdrawal, or transfer.

#### Acceptance Criteria

1. WHEN a student submits a POST request to `/api/clearance/initiate` with a valid JWT and optional `academicYear`, `semester`, and `requestType` fields, THE ClearanceManagementSystem SHALL create a new ClearanceRequest record with status PENDING and create one ClearanceApproval record per active ClearanceDepartment.
2. WHEN a student submits a clearance initiation request and the student already has an active ClearanceRequest with status PENDING or PARTIALLY_CLEARED for the same `requestType`, THE ClearanceManagementSystem SHALL reject the request with HTTP 409 and a descriptive error message.
3. WHEN a student submits a clearance initiation request and the student's most recent ClearanceRequest of the same `requestType` has status REJECTED and was rejected within the last 24 hours, THE ClearanceManagementSystem SHALL reject the request with HTTP 429 and a message indicating the remaining cooldown time in hours.
4. WHEN a clearance initiation request is processed, THE ClearanceManagementSystem SHALL check all laptops owned by the student for `securityStatus` of LOST or STOLEN, and IF any such laptop exists, THE ClearanceManagementSystem SHALL set the ClearanceRequest `blocked` field to true and record the blocking laptop's id in `blockedByLaptopId`.
5. WHEN a ClearanceRequest is successfully created, THE ClearanceManagementSystem SHALL insert a ClearanceAuditLog entry with action `REQUEST_INITIATED` and the requesting student's user id as `performedById`.
6. WHEN a ClearanceRequest is successfully created, THE ClearanceManagementSystem SHALL return the full ClearanceRequest record including all ClearanceApproval records with their department names and codes.
7. IF the authenticated user's role is not STUDENT, THEN THE ClearanceManagementSystem SHALL return HTTP 403.

### Requirement 2

**User Story:** As a student, I want to view the status of my clearance request, so that I can track which departments have approved or rejected my clearance.

#### Acceptance Criteria

1. WHEN a student sends a GET request to `/api/clearance/status/:studentId` with a valid JWT, THE ClearanceManagementSystem SHALL return the most recent active ClearanceRequest for that student along with all associated ClearanceApproval records, their department names, and a computed `progressPercentage`.
2. WHEN the status endpoint is called, THE ClearanceManagementSystem SHALL also return the last 3 completed (CLEARED) ClearanceRequests for that student in a `history` array.
3. WHEN no active ClearanceRequest exists for the given `studentId`, THE ClearanceManagementSystem SHALL return HTTP 404 with a descriptive message.
4. WHILE the authenticated user's role is STUDENT, THE ClearanceManagementSystem SHALL enforce that the `studentId` in the path matches the student's own `studentId` field on their User record, returning HTTP 403 if it does not match.
5. WHERE the authenticated user's role is ADMIN or any Officer role, THE ClearanceManagementSystem SHALL allow retrieval of any student's clearance status without the ownership restriction.

### Requirement 3

**User Story:** As a department officer, I want to view the pending clearance approvals in my department's queue, so that I can process them in order.

#### Acceptance Criteria

1. WHEN an Officer sends a GET request to `/api/clearance/department/:deptId/queue` with a valid JWT, THE ClearanceManagementSystem SHALL return a paginated list of ClearanceApproval records for the specified department, defaulting to page 1 with 20 records per page, ordered by `requestedAt` ascending.
2. WHEN the queue endpoint receives `status`, `dateFrom`, `dateTo`, or `search` query parameters, THE ClearanceManagementSystem SHALL filter the results accordingly, where `search` matches against student name or student id.
3. WHILE the authenticated user is not assigned to the requested department via a DepartmentAssignment record AND the user's role is not ADMIN, THE ClearanceManagementSystem SHALL return HTTP 403.
4. WHEN the department queue is returned, THE ClearanceManagementSystem SHALL include the student's name, student id, department name, and the overall ClearanceRequest status alongside each ClearanceApproval record.
5. IF the `deptId` does not correspond to an active ClearanceDepartment, THEN THE ClearanceManagementSystem SHALL return HTTP 404.
6. WHEN the queue endpoint is called, THE ClearanceManagementSystem SHALL return pagination metadata including `total`, `page`, `pageSize`, and `totalPages` in the response.

### Requirement 4

**User Story:** As a department officer, I want to approve a clearance approval record, so that the student can progress through the clearance workflow.

#### Acceptance Criteria

1. WHEN an Officer sends a POST request to `/api/clearance/approve/:approvalId` with a valid JWT and an optional `comment` body field, THE ClearanceManagementSystem SHALL set the ClearanceApproval status to APPROVED, record the officer's user id as `approverId`, and set `actedAt` to the current timestamp.
2. WHEN a ClearanceApproval is approved and all ClearanceApproval records for the parent request have status APPROVED or SKIPPED, THE ClearanceManagementSystem SHALL update the ClearanceRequest status to CLEARED.
3. WHEN a ClearanceApproval is approved and at least one ClearanceApproval remains PENDING, THE ClearanceManagementSystem SHALL update the ClearanceRequest status to PARTIALLY_CLEARED.
4. WHEN an approval action is performed, THE ClearanceManagementSystem SHALL insert a ClearanceAuditLog entry with action `DEPARTMENT_APPROVED`, the officer's user id as `performedById`, and the department id stored in `meta`.
5. WHEN an approval action is performed, THE ClearanceManagementSystem SHALL create a Notification record of type `CLEARANCE_APPROVED` addressed to the student with the department name in the body.
6. WHILE the ClearanceApproval status is already APPROVED or REJECTED, THE ClearanceManagementSystem SHALL return HTTP 409 indicating the approval has already been acted upon.
7. WHILE the authenticated officer is not assigned to the department of the targeted ClearanceApproval AND the user's role is not ADMIN, THE ClearanceManagementSystem SHALL return HTTP 403.

### Requirement 5

**User Story:** As a department officer, I want to reject a clearance approval record with a reason, so that the student is informed of outstanding issues.

#### Acceptance Criteria

1. WHEN an Officer sends a POST request to `/api/clearance/reject/:approvalId` with a valid JWT and a non-blank `comment` body field, THE ClearanceManagementSystem SHALL set the ClearanceApproval status to REJECTED, record the officer's user id as `approverId`, and set `actedAt` to the current timestamp.
2. IF the `comment` field is absent or composed entirely of whitespace in a rejection request, THEN THE ClearanceManagementSystem SHALL return HTTP 400 with a message indicating a reason is required.
3. WHEN a ClearanceApproval is rejected, THE ClearanceManagementSystem SHALL update the parent ClearanceRequest status to REJECTED.
4. WHEN a rejection action is performed, THE ClearanceManagementSystem SHALL insert a ClearanceAuditLog entry with action `DEPARTMENT_REJECTED`, the officer's user id as `performedById`, and the department id and comment stored in `meta`.
5. WHEN a rejection action is performed, THE ClearanceManagementSystem SHALL create a Notification record of type `CLEARANCE_REJECTED` addressed to the student with the department name and rejection comment in the body.
6. WHILE the ClearanceApproval status is already APPROVED or REJECTED, THE ClearanceManagementSystem SHALL return HTTP 409 indicating the approval has already been acted upon.
7. WHILE the authenticated officer is not assigned to the department of the targeted ClearanceApproval AND the user's role is not ADMIN, THE ClearanceManagementSystem SHALL return HTTP 403.

### Requirement 6

**User Story:** As an admin, I want to reset a rejected clearance request, so that a student can resume the clearance process after resolving outstanding issues.

#### Acceptance Criteria

1. WHEN an ADMIN sends a POST request to `/api/clearance/reset/:requestId` with a valid JWT, THE ClearanceManagementSystem SHALL set all REJECTED ClearanceApproval records for that request back to PENDING and update the ClearanceRequest status to PARTIALLY_CLEARED if any approvals are already APPROVED, otherwise to PENDING.
2. WHEN a reset is performed, THE ClearanceManagementSystem SHALL re-run the laptop security check and clear the `blocked` flag and `blockedByLaptopId` if no LOST or STOLEN laptops remain.
3. WHEN a reset is performed, THE ClearanceManagementSystem SHALL insert a ClearanceAuditLog entry with action `REQUEST_RESET` and the admin's user id as `performedById`.
4. IF the ClearanceRequest does not exist or its status is not REJECTED, THEN THE ClearanceManagementSystem SHALL return HTTP 400 with a descriptive message.
5. IF the authenticated user's role is not ADMIN, THEN THE ClearanceManagementSystem SHALL return HTTP 403.

### Requirement 7

**User Story:** As an admin, I want to manage clearance departments and officer assignments, so that I can configure the clearance workflow.

#### Acceptance Criteria

1. WHEN an ADMIN sends a POST request to `/api/clearance/departments` with `code`, `name`, and optional `description` and `orderIndex` fields, THE ClearanceManagementSystem SHALL create a new ClearanceDepartment record and return it with HTTP 201.
2. WHEN an ADMIN sends a GET request to `/api/clearance/departments`, THE ClearanceManagementSystem SHALL return all ClearanceDepartment records ordered by `orderIndex` ascending.
3. WHEN an ADMIN sends a PATCH request to `/api/clearance/departments/:deptId` with any subset of `name`, `description`, `isActive`, or `orderIndex`, THE ClearanceManagementSystem SHALL update only the provided fields and return the updated record.
4. WHEN an ADMIN sends a POST request to `/api/clearance/departments/:deptId/assign` with a `userId` body field, THE ClearanceManagementSystem SHALL create a DepartmentAssignment record linking that user to the department, returning HTTP 409 if the assignment already exists.
5. WHEN an ADMIN sends a DELETE request to `/api/clearance/departments/:deptId/assign/:userId`, THE ClearanceManagementSystem SHALL remove the DepartmentAssignment record and return HTTP 200.
6. IF the authenticated user's role is not ADMIN for any department management endpoint, THEN THE ClearanceManagementSystem SHALL return HTTP 403.

### Requirement 8

**User Story:** As an admin, I want to view clearance analytics and statistics, so that I can identify bottlenecks and monitor department performance.

#### Acceptance Criteria

1. WHEN an ADMIN sends a GET request to `/api/clearance/analytics`, THE ClearanceManagementSystem SHALL return aggregate counts of ClearanceRequests grouped by status.
2. WHEN the analytics endpoint is called, THE ClearanceManagementSystem SHALL return per-department metrics including total approvals processed, average time from PENDING to action in hours, and count of REJECTED approvals.
3. WHEN the analytics endpoint receives `dateFrom` and `dateTo` query parameters, THE ClearanceManagementSystem SHALL restrict all aggregate calculations to ClearanceRequests with `requestedAt` within that date range.
4. IF the authenticated user's role is not ADMIN, THEN THE ClearanceManagementSystem SHALL return HTTP 403.

### Requirement 9

**User Story:** As a system, I want all clearance endpoints to be protected by JWT authentication, so that only authenticated users can access clearance data.

#### Acceptance Criteria

1. WHEN any request is made to a clearance endpoint without a valid JWT in the `Authorization: Bearer <token>` header, THE ClearanceManagementSystem SHALL return HTTP 401.
2. WHEN any request is made to a clearance endpoint with a JWT whose role does not satisfy the endpoint's role requirement, THE ClearanceManagementSystem SHALL return HTTP 403.
3. THE ClearanceManagementSystem SHALL use the existing `protect` middleware from `backend/src/middleware/auth.middleware.js` for all clearance routes.
4. THE ClearanceManagementSystem SHALL use the existing `allowRoles` middleware from `backend/src/middleware/auth.middleware.js` to enforce role-based access on all clearance routes.
