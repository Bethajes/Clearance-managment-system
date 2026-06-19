# Requirements Document

## Introduction

The Exception-Based Clearance Management System enables AASTU to manage student clearance through a default-cleared model. Every student starts as fully cleared for every office. Offices only act when a problem exists — by placing a hold. A student's clearance status is determined solely by the count of active holds: zero holds means fully cleared; one or more holds means clearance is blocked. This model mirrors banking fraud flags and GitHub issue tracking, where everything is healthy by default and only problems require action. The system covers the officer dashboard, hold placement and removal, guard integration, student dashboard, and real-time synchronization.

## Glossary

- **ClearanceHold**: A record representing an active problem a department has flagged against a student, blocking their clearance until resolved.
- **HoldType**: The category of the hold — one of: UNRETURNED_BOOK, UNPAID_FEE, MISSING_DOCUMENT, EQUIPMENT_NOT_RETURNED, PROPERTY_DAMAGE, ACADEMIC_ISSUE, OTHER.
- **HoldSeverity**: The urgency level of the hold — one of: LOW, MEDIUM, HIGH, CRITICAL.
- **Active Hold**: A ClearanceHold record where `isActive = true`.
- **ClearanceStatus**: The computed status of a student — FULLY_CLEARED when active hold count is 0, CLEARANCE_HOLDS_DETECTED when active hold count is greater than 0.
- **ClearanceDepartment**: A configured office that participates in the clearance workflow (e.g., Library, Finance, Dormitory, Registrar).
- **DepartmentAssignment**: A record linking a User (officer) to a ClearanceDepartment, granting them authority to place and remove holds.
- **Officer**: A User with role LIBRARY_OFFICER, FINANCE_OFFICER, DORM_OFFICER, REGISTRAR_OFFICER, DEPARTMENT_OFFICER, or LAPTOP_SECURITY_OFFICER.
- **Student**: A user with role STUDENT who is subject to the clearance process.
- **Guard**: A user with role GUARD who scans students or laptops at exit points.
- **JWT**: JSON Web Token used for stateless authentication, verified by the existing `protect` middleware.
- **Pool**: The existing `pg` connection pool exported from `backend/src/lib/db.js`, used for all raw SQL queries.
- **activeHoldsCount**: The integer count of ClearanceHold records for a given student where `isActive = true`.
- **Real-Time Sync**: Immediate propagation of clearance status changes to connected dashboards via WebSocket.

---

## Requirements

### Requirement 1

**User Story:** As a student, I want my clearance status to default to fully cleared, so that I do not need to take any action unless an office has flagged an issue.

#### Acceptance Criteria

1. THE ClearanceManagementSystem SHALL treat every student as fully cleared by default, requiring no approval or action from any office under normal circumstances.
2. WHEN a student's `activeHoldsCount` equals 0, THE ClearanceManagementSystem SHALL set the student's ClearanceStatus to FULLY_CLEARED and return the message "Student has no pending obligations."
3. WHEN a student's `activeHoldsCount` is greater than 0, THE ClearanceManagementSystem SHALL set the student's ClearanceStatus to CLEARANCE_HOLDS_DETECTED and return the message "Student has unresolved obligations and cannot receive final clearance."
4. THE ClearanceManagementSystem SHALL compute ClearanceStatus solely from `activeHoldsCount` and SHALL NOT require any officer approval action to achieve FULLY_CLEARED status.

---

### Requirement 2

**User Story:** As a department officer, I want to view my department's clearance queue, so that I can see which students have active holds and manage them efficiently.

#### Acceptance Criteria

1. WHEN an Officer sends a GET request to `/api/holds/department/:deptId` with a valid JWT, THE ClearanceManagementSystem SHALL return a paginated list of students with holds for that department, defaulting to page 1 with 20 records per page.
2. WHEN the department queue endpoint is called, THE ClearanceManagementSystem SHALL return top statistics including: fully cleared student count, active holds count, high severity holds count, and holds created today.
3. WHEN the department queue is returned, THE ClearanceManagementSystem SHALL include per student: photo, name, student ID, department, active holds count, last updated timestamp, and the list of holds.
4. WHEN the queue endpoint receives `search`, `severity`, `dateFrom`, or `dateTo` query parameters, THE ClearanceManagementSystem SHALL filter results accordingly, where `search` matches against student name or student ID.
5. WHILE the authenticated user is not assigned to the requested department via a DepartmentAssignment record AND the user's role is not ADMIN, THE ClearanceManagementSystem SHALL return HTTP 403.
6. IF the `deptId` does not correspond to an active ClearanceDepartment, THEN THE ClearanceManagementSystem SHALL return HTTP 404.
7. WHEN the queue endpoint is called, THE ClearanceManagementSystem SHALL return pagination metadata including `total`, `page`, `pageSize`, and `totalPages`.

---

### Requirement 3

**User Story:** As a department officer, I want to place a hold on a student, so that I can flag an issue that prevents the student from receiving final clearance.

#### Acceptance Criteria

1. WHEN an Officer sends a POST request to `/api/holds` with valid `studentId`, `departmentId`, `holdType`, `severity`, `reason`, and optional `expectedResolutionDate` fields, THE ClearanceManagementSystem SHALL create a new active ClearanceHold record and return HTTP 201.
2. IF the `reason` field is absent or composed entirely of whitespace in a place-hold request, THEN THE ClearanceManagementSystem SHALL return HTTP 400 with a message indicating reason is required.
3. IF the `holdType` is not one of UNRETURNED_BOOK, UNPAID_FEE, MISSING_DOCUMENT, EQUIPMENT_NOT_RETURNED, PROPERTY_DAMAGE, ACADEMIC_ISSUE, or OTHER, THEN THE ClearanceManagementSystem SHALL return HTTP 400.
4. IF the `severity` is not one of LOW, MEDIUM, HIGH, or CRITICAL, THEN THE ClearanceManagementSystem SHALL return HTTP 400.
5. WHEN a hold is placed, THE ClearanceManagementSystem SHALL create a Notification of type CLEARANCE_HOLD addressed to the student with the department name and reason in the body.
6. WHEN a hold is placed, THE ClearanceManagementSystem SHALL emit a real-time WebSocket event to the student's channel and to guard dashboards immediately.
7. IF the `studentId` does not correspond to an existing Student record, THEN THE ClearanceManagementSystem SHALL return HTTP 404.
8. IF the `departmentId` does not correspond to an active ClearanceDepartment, THEN THE ClearanceManagementSystem SHALL return HTTP 404.

---

### Requirement 4

**User Story:** As a department officer, I want to remove a hold from a student, so that the student's clearance status can automatically recalculate.

#### Acceptance Criteria

1. WHEN an Officer sends a DELETE request to `/api/holds/:holdId` with a valid JWT and an optional `resolutionNote` body field, THE ClearanceManagementSystem SHALL set the ClearanceHold `isActive` to false, record `resolvedAt`, and record `resolvedById`.
2. WHEN a hold is removed, THE ClearanceManagementSystem SHALL automatically recalculate the student's ClearanceStatus based on the new `activeHoldsCount`.
3. WHEN a hold is removed, THE ClearanceManagementSystem SHALL create a Notification of type CLEARANCE_HOLD_REMOVED addressed to the student indicating the hold was lifted.
4. WHEN a hold is removed, THE ClearanceManagementSystem SHALL emit a real-time WebSocket event to the student's channel and to guard dashboards immediately.
5. IF the ClearanceHold with the given `holdId` does not exist, THEN THE ClearanceManagementSystem SHALL return HTTP 404.
6. IF the ClearanceHold `isActive` is already false, THEN THE ClearanceManagementSystem SHALL return HTTP 409 indicating the hold has already been resolved.
7. WHILE the authenticated officer is not assigned to the department that placed the hold AND the user's role is not ADMIN, THE ClearanceManagementSystem SHALL return HTTP 403.

---

### Requirement 5

**User Story:** As a student, I want to view my clearance status and active holds, so that I can understand what issues are preventing my clearance.

#### Acceptance Criteria

1. WHEN a student sends a GET request to `/api/holds/student/:studentId` with a valid JWT, THE ClearanceManagementSystem SHALL return the student's ClearanceStatus, `activeHoldsCount`, and all holds (active and resolved).
2. WHEN the student holds endpoint is called, THE ClearanceManagementSystem SHALL include per hold: hold type, severity, reason, department name, placed-by officer name, expected resolution date, resolved date, and resolution note.
3. WHILE the authenticated user's role is STUDENT, THE ClearanceManagementSystem SHALL enforce that the `studentId` in the path matches the student's own `studentId` field, returning HTTP 403 if it does not match.
4. WHERE the authenticated user's role is ADMIN or any Officer role, THE ClearanceManagementSystem SHALL allow retrieval of any student's hold status without the ownership restriction.

---

### Requirement 6

**User Story:** As a guard, I want to see a student's clearance status when scanning them, so that I can decide whether to authorize their exit.

#### Acceptance Criteria

1. WHEN a Guard scans a student and the student's `activeHoldsCount` equals 0, THE ClearanceManagementSystem SHALL display ClearanceStatus FULLY_CLEARED and authorize exit.
2. WHEN a Guard scans a student and the student's `activeHoldsCount` is greater than 0, THE ClearanceManagementSystem SHALL display ClearanceStatus CLEARANCE_HOLDS_DETECTED, list each active hold with department name and reason, and display the recommendation "DO NOT AUTHORIZE FINAL EXIT".
3. WHEN active holds are displayed to the Guard, THE ClearanceManagementSystem SHALL include for each hold: the department name, hold type, and reason.

---

### Requirement 7

**User Story:** As a department officer, I want to view all active holds across my department, so that I can manage outstanding obligations effectively.

#### Acceptance Criteria

1. WHEN an Officer or Admin sends a GET request to `/api/holds/active` with a valid JWT, THE ClearanceManagementSystem SHALL return all active holds with student name, student department, hold type, office name, severity, reason, created date, and officer name.
2. WHEN the active holds endpoint receives `severity`, `department`, `dateFrom`, or `dateTo` query parameters, THE ClearanceManagementSystem SHALL filter results accordingly.
3. WHEN the active holds list is returned, THE ClearanceManagementSystem SHALL order results by severity descending (CRITICAL first) then by created date descending.
4. WHEN the active holds endpoint is called, THE ClearanceManagementSystem SHALL return pagination metadata including `total`, `page`, `pageSize`, and `totalPages`.

---

### Requirement 8

**User Story:** As a system, I want all hold and clearance endpoints to be protected by JWT authentication, so that only authenticated and authorized users can manage holds.

#### Acceptance Criteria

1. WHEN any request is made to a holds endpoint without a valid JWT in the `Authorization: Bearer <token>` header, THE ClearanceManagementSystem SHALL return HTTP 401.
2. WHEN any request is made to a holds endpoint with a JWT whose role does not satisfy the endpoint's role requirement, THE ClearanceManagementSystem SHALL return HTTP 403.
3. THE ClearanceManagementSystem SHALL use the existing `protect` middleware from `backend/src/middleware/auth.middleware.js` for all holds routes.

---

### Requirement 9

**User Story:** As a developer, I want real-time synchronization when holds are placed or removed, so that all dashboards reflect the current clearance state immediately.

#### Acceptance Criteria

1. WHEN an office places a hold, THE ClearanceManagementSystem SHALL emit a WebSocket event to the student's personal channel (`clearance:<studentId>`) and to the global channel within 1 second of the hold being persisted.
2. WHEN an office removes a hold, THE ClearanceManagementSystem SHALL emit a WebSocket event with the recalculated ClearanceStatus to the student's personal channel and to the global channel within 1 second of the removal being persisted.
3. WHEN a WebSocket clearance-update event is emitted, THE ClearanceManagementSystem SHALL include: `studentId`, `activeHolds` count, `isFullyCleared` boolean, `status` string, and `message` string.

---

### Requirement 10

**User Story:** As a UI designer, I want the officer dashboard to show the correct actions for the exception-based model, so that the interface reflects the business rules accurately.

#### Acceptance Criteria

1. THE ClearanceManagementSystem SHALL NOT display an "Approve" button in any officer-facing clearance UI, because students are approved by default.
2. WHEN rendering the officer clearance queue, THE ClearanceManagementSystem SHALL display the following action buttons per student row: View (👁), Place Hold (🔴), and Remove Hold (🔓) where a hold exists.
3. WHEN rendering the place-hold modal, THE ClearanceManagementSystem SHALL provide fields for: Hold Type (dropdown), Severity (dropdown), Reason (text area), and Expected Resolution Date (date picker), with Cancel and Place Hold buttons.
4. WHEN rendering the officer dashboard statistics, THE ClearanceManagementSystem SHALL display: Fully Cleared Students count, Active Holds count, High Severity Holds count, and Holds Created Today count.
