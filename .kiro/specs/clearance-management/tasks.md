# Implementation Plan

- [x] 1. Fix backend holds controller bugs and add missing validation
  - [x] 1.1 Fix LIMIT/OFFSET parameter interpolation in `getDepartmentHoldsQueue`
    - Replace raw `${idx}` template literals for LIMIT and OFFSET with proper `$N` parameterized placeholders
    - _Requirements: 2.1, 2.7_
  - [x] 1.2 Add officer department-assignment check to `placeHold`
    - Before inserting a hold, verify the officer is assigned to the given `departmentId` (or is ADMIN); return 403 if not
    - _Requirements: 3.1_
  - [x] 1.3 Write property test — Property 4: Place hold requires non-blank reason
    - **Property 4: Blank reason returns HTTP 400**
    - **Validates: Requirements 3.2**

- [-] 2. Implement `getStudentHolds` correctness and status engine
  - [-] 2.1 Verify the status computation in `getStudentHolds` returns correct shape
    - Confirm response includes `isFullyCleared`, `activeHoldsCount`, `status`, `message`, and the full `holds` array with all required per-hold fields (holdType, severity, reason, departmentName, placedByName, expectedResolutionDate, resolvedAt, resolutionNote)
    - _Requirements: 5.1, 5.2_
  - [ ]* 2.2 Write property test — Property 1: Default cleared — no holds means fully cleared
    - **Property 1: isFullyCleared === (activeHoldsCount === 0) for all counts**
    - **Validates: Requirements 1.2, 1.3**
  - [ ]* 2.3 Write property test — Property 2: Hold detection — active hold triggers CLEARANCE_HOLDS_DETECTED
    - **Property 2: Any student with activeHoldsCount > 0 has isFullyCleared = false**
    - **Validates: Requirements 1.3**

- [ ] 3. Implement place-hold and remove-hold round trip
  - [ ] 3.1 Verify `placeHold` sets `isActive = true` and emits WebSocket update
    - Confirm hold record is inserted with `isActive = true`; confirm `emitHoldUpdate` is called after commit
    - _Requirements: 3.1, 3.6, 9.1_
  - [ ] 3.2 Verify `removeHold` sets `isActive = false`, records `resolvedAt`/`resolvedById`, and emits WebSocket update
    - Confirm `isActive = false`, `resolvedAt = NOW()`, `resolvedById` is set; confirm 409 if already resolved
    - _Requirements: 4.1, 4.6, 9.2_
  - [ ]* 3.3 Write property test — Property 3: Place then remove hold is a round trip
    - **Property 3: Place a hold then remove it; student returns to FULLY_CLEARED**
    - **Validates: Requirements 1.4, 4.2**
  - [ ]* 3.4 Write property test — Property 5: Remove hold idempotent guard
    - **Property 5: Calling remove on an already-resolved hold returns HTTP 409**
    - **Validates: Requirements 4.6**

- [ ] 4. Checkpoint — Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Fix `getActiveHolds` severity ordering and pagination
  - [ ] 5.1 Ensure the ORDER BY clause sorts CRITICAL → HIGH → MEDIUM → LOW
    - Verify the CASE expression for severity ordering is correct in the SQL query
    - _Requirements: 7.3_
  - [ ] 5.2 Return pagination metadata `total`, `page`, `pageSize`, `totalPages` in the response
    - _Requirements: 7.4_
  - [ ]* 5.3 Write property test — Property 7: Active holds list ordering by severity
    - **Property 7: All returned holds are ordered by severity descending (CRITICAL first)**
    - **Validates: Requirements 7.3**

- [ ] 6. Verify WebSocket payload shape
  - [ ] 6.1 Confirm `emitHoldUpdate` emits payload with all required fields
    - Payload must include: `studentId`, `activeHolds` (integer), `isFullyCleared` (boolean), `status` (string), `message` (string)
    - _Requirements: 9.3_
  - [ ]* 6.2 Write property test — Property 8: WebSocket payload completeness
    - **Property 8: Every emitted clearance-update payload contains all 5 required fields**
    - **Validates: Requirements 9.3**

- [ ] 7. Update `DashboardAnalytics` component to show correct 4 stats
  - Display: 🟢 Fully Cleared Students, 🔴 Active Holds, ⚠ High Severity Holds, 📈 Holds Created Today
  - Remove any references to "Approved" or "Pending" approval counts
  - _Requirements: 2.2, 10.4_

- [ ] 8. Update `StudentDetailDrawer` to remove Approve button and show holds
  - Remove any Approve button from the drawer
  - Display the student's active holds list with hold type, severity, reason, and department name
  - _Requirements: 10.1, 10.2_

- [ ] 9. Wire up holds routes in Express app
  - Confirm `holds.routes.js` is imported and mounted as `app.use('/api/holds', holdsRoutes)` in `backend/src/index.js`
  - Confirm all 5 routes are registered with correct `protect` and `allowRoles` middleware
  - _Requirements: 8.1, 8.2, 8.3_

- [ ] 10. Final Checkpoint — Ensure all tests pass, ask the user if questions arise.
