# Design Document — Clearance Auto-Verification System

## Overview

The Clearance Auto-Verification System extends the existing AASTU Digital Clearance Management System by adding automated verification capabilities for all eight clearance departments. The system queries the central student database to automatically verify student records against department-specific criteria, reducing manual review to exceptional cases only. This enhancement integrates with the existing clearance workflow, adding auto-verification logic, real-time dashboards, performance optimizations for large student batches, and comprehensive audit logging.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Frontend (React)                         │
│  • Real-time clearance dashboard                            │
│  • Department officer queues with auto-verification status  │
│  • Student clearance status view                            │
└───────────────────────┬─────────────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────────────┐
│                Express.js API (Backend)                     │
│  • /api/clearance/auto-verify/* endpoints                   │
│  • WebSocket server for real-time updates                   │
│  • Integration with existing clearance routes               │
└───────────────────────┬─────────────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────────────┐
│              Auto-Verification Service Layer                │
│  • Department-specific verification engines                 │
│  • Central database query optimization                      │
│  • Caching layer (Redis)                                    │
│  • Audit logging service                                    │
└───────────────────────┬─────────────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────────────┐
│              Central PostgreSQL Database                    │
│  • Student academic records                                 │
│  • Library borrowings & fines                               │
│  • Financial transactions                                   │
│  • Dormitory inspection records                             │
│  • Disciplinary records                                     │
│  • Service obligation tracking                              │
│  • Project & equipment records                              │
│  • Existing laptop security data                            │
└─────────────────────────────────────────────────────────────┘
```

## Components and Interfaces

### 1. Auto-Verification Service (`backend/src/services/autoVerification.service.js`)

Core service that orchestrates department-specific verification:

```javascript
export class AutoVerificationService {
  async verifyStudent(studentId, departmentCode) {
    // Routes to appropriate department verifier
  }
  
  async bulkVerifyStudents(studentIds) {
    // Parallel verification with rate limiting
  }
  
  async getVerificationStatus(studentId) {
    // Returns verification results across all departments
  }
}
```

### 2. Department Verification Engines

Each department has a dedicated verification engine:

- **RegistrarVerifier**: Checks academic records, registration status
- **LibraryVerifier**: Checks book returns, fines, overdue items  
- **FinanceVerifier**: Verifies tuition payments, outstanding fees
- **DormitoryVerifier**: Checks room inspections, property records
- **DisciplineVerifier**: Verifies conduct records, disciplinary actions
- **StudentAffairsVerifier**: Checks service obligations, extracurricular
- **DepartmentHeadVerifier**: Verifies project completion, equipment returns
- **LaptopSecurityVerifier**: Existing system - checks device registration, theft status

### 3. Database Schema Additions

New tables needed for auto-verification:

```sql
-- Library borrowings and fines
CREATE TABLE library_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  book_isbn VARCHAR(20),
  borrow_date TIMESTAMP,
  due_date TIMESTAMP,
  return_date TIMESTAMP,
  fine_amount DECIMAL(10,2),
  status VARCHAR(20) CHECK (status IN ('ACTIVE', 'RETURNED', 'OVERDUE', 'LOST')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Financial transactions
CREATE TABLE financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  transaction_type VARCHAR(20) CHECK (transaction_type IN ('TUITION', 'FEE', 'FINE', 'OTHER')),
  amount DECIMAL(10,2),
  payment_date TIMESTAMP,
  academic_year VARCHAR(9),
  semester VARCHAR(10),
  status VARCHAR(20) CHECK (status IN ('PAID', 'PENDING', 'OVERDUE', 'WAIVED')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Dormitory inspection records
CREATE TABLE dormitory_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  room_number VARCHAR(10),
  inspection_date TIMESTAMP,
  inspector_id UUID REFERENCES users(id),
  status VARCHAR(20) CHECK (status IN ('PASSED', 'FAILED', 'PENDING')),
  issues TEXT,
  resolved_date TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Disciplinary records
CREATE TABLE disciplinary_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  incident_date TIMESTAMP,
  description TEXT,
  severity VARCHAR(20) CHECK (severity IN ('MINOR', 'MAJOR', 'CRITICAL')),
  resolution TEXT,
  resolved_date TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Service obligations
CREATE TABLE service_obligations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  obligation_type VARCHAR(30),
  hours_required INTEGER,
  hours_completed INTEGER,
  deadline_date TIMESTAMP,
  status VARCHAR(20) CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Project and equipment records
CREATE TABLE project_equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  project_code VARCHAR(20),
  equipment_id VARCHAR(30),
  checkout_date TIMESTAMP,
  expected_return_date TIMESTAMP,
  actual_return_date TIMESTAMP,
  condition_on_return VARCHAR(20),
  status VARCHAR(20) CHECK (status IN ('CHECKED_OUT', 'RETURNED', 'OVERDUE', 'DAMAGED')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Auto-verification results cache
CREATE TABLE verification_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  department_code VARCHAR(20),
  verification_result JSONB,
  verified_at TIMESTAMP,
  expires_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Verification audit logs
CREATE TABLE verification_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  department_code VARCHAR(20),
  action VARCHAR(30),
  performed_by UUID REFERENCES users(id),
  old_status VARCHAR(20),
  new_status VARCHAR(20),
  verification_data JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 4. API Endpoints

New endpoints for auto-verification:

```
POST   /api/clearance/auto-verify/student/:studentId
  • Triggers auto-verification for all departments
  • Returns comprehensive verification results

GET    /api/clearance/auto-verify/status/:studentId
  • Returns current verification status across departments
  • Includes auto-approval flags and manual review reasons

POST   /api/clearance/auto-verify/bulk
  • Accepts CSV/JSON batch of student IDs
  • Returns job ID for tracking bulk verification progress

GET    /api/clearance/auto-verify/job/:jobId
  • Returns progress and results of bulk verification job

GET    /api/clearance/auto-verify/department/:deptCode/queue
  • Returns department queue with auto-verification status
  • Filterable by verification status (auto-approved, needs-review)

POST   /api/clearance/auto-verify/override/:approvalId
  • Allows manual override of auto-verification results
  • Requires justification and officer approval

GET    /api/clearance/auto-verify/analytics
  • Returns verification statistics and performance metrics
```

### 5. WebSocket Events for Real-time Updates

```
verification:started
  { studentId, requestId, timestamp }

verification:completed  
  { studentId, requestId, outcomes, timestamp }

verification:status-changed
  { studentId, requestId, approvalId, departmentCode, status, verificationStatus, timestamp }

bulk:verification:progress
  { jobId, status, total, processed, percentage, phase, timestamp }

bulk:verification:completed
  { jobId, status, total, processed, results, timestamp }

notification:new
  { userId, eventType, title, body, deliveries, timestamp }
```

## Data Models

### Verification Result Model

```javascript
{
  studentId: "uuid",
  departmentCode: "REGISTRAR|LIBRARY|FINANCE|DORM|DISCIPLINE|AFFAIRS|DEPARTMENT|LAPTOP",
  verificationStatus: "PENDING|AUTO_APPROVED|NEEDS_REVIEW|REJECTED|BLOCKED",
  verifiedAt: "timestamp",
  verificationCriteria: [
    {
      criterion: "string",
      status: "PASS|FAIL|WARNING",
      details: "string",
      dataSource: "table_name.column_name"
    }
  ],
  autoApproved: boolean,
  needsManualReview: boolean,
  reviewReasons: ["string"],
  blockingIssues: ["string"],
  cacheKey: "string",
  expiresAt: "timestamp"
}
```

### Bulk Verification Job Model

```javascript
{
  jobId: "uuid",
  studentIds: ["uuid"],
  status: "PENDING|PROCESSING|COMPLETED|FAILED",
  totalStudents: number,
  processedStudents: number,
  results: {
    autoApproved: number,
    needsReview: number,
    rejected: number,
    blocked: number
  },
  startedAt: "timestamp",
  completedAt: "timestamp",
  errors: ["string"]
}
```

### Department Queue Item Model

```javascript
{
  approvalId: "uuid",
  studentId: "uuid",
  studentName: "string",
  studentDepartment: "string",
  verificationStatus: "string",
  autoVerified: boolean,
  verificationResult: "object",
  needsManualReview: boolean,
  reviewReasons: ["string"],
  requestedAt: "timestamp",
  priority: number // computed based on urgency factors
}
```

## Data Models

### Central Database Integration Model

The system integrates with existing tables and adds new ones:

**Existing Tables Used:**
- `students`: Core student data (id, name, department, email, photo, isActivated)
- `users`: User accounts with roles
- `laptops`: Device registration and security status
- `clearance_requests`: Existing clearance requests
- `clearance_approvals`: Existing department approvals

**New Tables (as defined above):**
- `library_records`: Book borrowings and fines
- `financial_transactions`: Tuition and fee payments
- `dormitory_inspections`: Room inspection records
- `disciplinary_records`: Conduct and disciplinary actions
- `service_obligations`: Service hour requirements
- `project_equipment`: Project and equipment checkouts
- `verification_cache`: Cached verification results
- `verification_audit_logs`: Audit trail for all verification actions

### Data Flow for Auto-Verification

1. **Clearance Initiation Trigger**
   - Student initiates clearance request
   - System triggers auto-verification for all departments
   - Each department verifier queries central database

2. **Department Verification Process**
   - Registrar: Query academic records, registration status
   - Library: Query borrowings, fines, overdue items
   - Finance: Query tuition payments, outstanding fees
   - Dormitory: Query inspection records, property issues
   - Discipline: Query conduct records, disciplinary actions
   - Student Affairs: Query service obligations
   - Department Head: Query project completion, equipment
   - Laptop Security: Query device registration, theft status

3. **Result Aggregation**
   - Combine results from all departments
   - Determine overall clearance status
   - Flag cases needing manual review
   - Cache results for performance

4. **Real-time Updates**
   - Push verification results to frontend
   - Update student dashboard
   - Notify department officers of manual review cases

### Performance Considerations

**Indexing Strategy:**
```sql
-- Student ID indexes for all verification tables
CREATE INDEX idx_library_records_student_id ON library_records(student_id);
CREATE INDEX idx_financial_transactions_student_id ON financial_transactions(student_id);
CREATE INDEX idx_dormitory_inspections_student_id ON dormitory_inspections(student_id);
CREATE INDEX idx_disciplinary_records_student_id ON disciplinary_records(student_id);
CREATE INDEX idx_service_obligations_student_id ON service_obligations(student_id);
CREATE INDEX idx_project_equipment_student_id ON project_equipment(student_id);

-- Composite indexes for common query patterns
CREATE INDEX idx_verification_cache_student_dept ON verification_cache(student_id, department_code);
CREATE INDEX idx_clearance_approvals_student_dept ON clearance_approvals(student_id, department_code);
```

**Caching Strategy:**
- Redis cache for verification results (TTL: 1 hour)
- In-memory cache for department queues
- Database query result caching for frequent patterns

**Bulk Processing Optimization:**
- Batch database operations (100 students per transaction)
- Parallel processing with worker threads
- Progress tracking with checkpointing
- Memory-efficient streaming for large datasets

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property Reflection Analysis

After analyzing the 50 acceptance criteria, I identified several patterns of redundancy and consolidated them into 25 core properties:

1. **Department verification patterns** (8 similar criteria → 1 comprehensive property)
2. **Notification patterns** (6 criteria → 2 properties)  
3. **Access control patterns** (5 criteria → 2 properties)
4. **Logging patterns** (5 criteria → 2 properties)
5. **Bulk processing patterns** (4 criteria → 2 properties)
6. **Remaining unique criteria** (22 criteria → 16 properties)

### Core Correctness Properties

**Property 1: Comprehensive Department Auto-Verification**
*For any* student and any clearance department (Registrar, Library, Finance, Dormitory, Discipline, Student Affairs, Department Head, Laptop Security), when processing a clearance approval, the system shall automatically query the central database for relevant records and apply department-specific verification criteria.
**Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9**

**Property 2: Auto-Approval for Complete Records**
*For any* student with complete and satisfactory records in a department's domain, the auto-verification system shall automatically approve the clearance without officer intervention.
**Validates: Requirements 1.10**

**Property 3: Manual Review Flagging for Incomplete Data**
*For any* student with incomplete data or exceptions in a department's verification criteria, the system shall flag the case for manual review with specific reasons derived from the central database.
**Validates: Requirements 1.11**

**Property 4: Laptop Security Block Propagation**
*For any* student who owns a laptop with securityStatus LOST or STOLEN, the system shall automatically block clearance requests across ALL departments, regardless of other department verification results.
**Validates: Requirements 2.1**

**Property 5: Security Block Resolution**
*For any* previously blocked clearance request where the laptop security issue is resolved (securityStatus updated to OK), the system shall automatically unblock the request and re-evaluate department verifications.
**Validates: Requirements 2.2**

**Property 6: Department-Specific Data Access**
*For any* department officer, the system shall enforce that they can only view and act on clearance approvals assigned to their specific department, with database-level filtering applied to all queries.
**Validates: Requirements 3.1, 10.1, 10.2**

**Property 7: Verification Status Transparency**
*For any* clearance approval in a department queue, the system shall clearly indicate whether the case has been auto-verified, auto-approved, or requires manual review, including specific verification failure reasons when applicable.
**Validates: Requirements 3.2, 3.3, 3.4**

**Property 8: Bulk Clearance Initiation**
*For any* batch of students uploaded by an administrator, the system shall create clearance requests for all students in the batch and automatically trigger verification across all departments for each student.
**Validates: Requirements 4.1, 4.2**

**Property 9: Student Dashboard Completeness**
*For any* student viewing their clearance dashboard, the system shall display current verification status for all eight departments, with real-time updates when auto-verification occurs or status changes.
**Validates: Requirements 5.1, 5.4**

**Property 10: Rejection Reason Aggregation**
*For any* clearance request rejected by multiple departments, the system shall aggregate all rejection reasons from the central database and present them to the student in a consolidated view.
**Validates: Requirements 5.2, 5.3**

**Property 11: Issue Resolution Re-verification**
*For any* student who resolves an outstanding issue (e.g., pays a fine, returns equipment), the system shall automatically re-verify the affected department and update clearance status accordingly.
**Validates: Requirements 5.5**

**Property 12: Comprehensive Audit Logging**
*For any* auto-verification action, manual override, system error, or data change affecting clearance status, the system shall create an audit log entry with all relevant details including criteria, data sources, results, and performer information.
**Validates: Requirements 7.1, 7.2, 7.3, 7.4**

**Property 13: Audit Log Query Capability**
*For any* audit log query, the system shall support filtering by date range, department, student, and action type, returning only records accessible based on the user's role and department assignment.
**Validates: Requirements 7.5, 10.3**

**Property 14: Manual Override with Justification**
*For any* officer override of auto-verification results, the system shall require a non-empty justification and log both the original auto-verification result and the manual decision.
**Validates: Requirements 8.1, 8.2, 8.5**

**Property 15: Override Pattern Monitoring**
*For any* pattern of frequent overrides by specific officers or departments exceeding defined thresholds, the system shall flag cases for administrative review and generate alerts.
**Validates: Requirements 8.3, 8.4**

**Property 16: Timely Notification Delivery**
*For any* case requiring manual review, clearance status change, bulk processing completion, or system performance threshold breach, the system shall deliver notifications through configured channels (in-app, email, SMS) based on user preferences.
**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**

**Property 17: Role-Based API Security**
*For any* API endpoint call, the system shall validate both JWT authentication and department authorization, enforcing that users can only access endpoints and data appropriate for their role.
**Validates: Requirements 10.4, 10.5**

**Property 18: Central Database Query on Clearance Initiation**
*For any* clearance request initiation, the system shall query the central student database for all relevant department data before creating clearance approvals.
**Validates: Requirements 1.1**

**Property 19: Student Search Across Database**
*For any* officer search query, the system shall return results from across all students in the central database, not limited to currently active clearance requests.
**Validates: Requirements 3.5**

**Property 20: Bulk Processing Progress Tracking**
*For any* bulk clearance operation, the system shall provide real-time progress tracking and completion reports accessible to administrators.
**Validates: Requirements 4.4**

**Property 21: Immediate Data Availability**
*For any* new student added to the system, the system shall make them immediately visible in all department queues for clearance processing.
**Validates: Requirements 4.5**

**Property 22: Security Block Notification**
*For any* clearance request blocked due to laptop security issues, the system shall notify the student with specific blocking reasons and maintain the block until security status is resolved.
**Validates: Requirements 2.3, 2.4**

**Property 23: Database Index Utilization**
*For any* query against frequently accessed student data columns, the system shall utilize appropriate database indexes to maintain performance with 4000+ students.
**Validates: Requirements 6.1**

**Property 24: Query Optimization for Department Queues**
*For any* department queue query, the system shall implement optimization techniques to ensure response times remain within acceptable limits under load.
**Validates: Requirements 6.2**

**Property 25: Caching for Real-time Dashboards**
*For any* real-time dashboard data request, the system shall implement caching strategies for frequently accessed data to maintain system responsiveness.
**Validates: Requirements 6.3**

## Error Handling

The auto-verification system implements a multi-layered error handling strategy:

### 1. Verification Errors
- **Data Unavailable**: When central database records are missing or inaccessible, the system flags for manual review with "DATA_UNAVAILABLE" reason
- **Validation Failures**: When records fail department-specific criteria, the system provides specific failure reasons (e.g., "OUTSTANDING_FINE: $50.00")
- **Connection Issues**: When database connections fail, the system retries with exponential backoff (max 3 attempts) before marking as "VERIFICATION_FAILED"

### 2. Performance Errors
- **Timeout Handling**: Queries exceeding 5-second timeout are cancelled and marked for manual review
- **Resource Limits**: Bulk operations exceeding memory limits are processed in batches with checkpointing
- **Rate Limiting**: Database queries are rate-limited to prevent overload

### 3. Security Errors
- **Authorization Failures**: Unauthorized department access attempts are logged and blocked with HTTP 403
- **Data Integrity**: Transactions ensure atomic updates; failed transactions roll back completely
- **Audit Trail**: All errors generate audit logs with stack traces and context

### Error Response Format
```json
{
  "error": {
    "code": "VERIFICATION_FAILED",
    "message": "Library verification failed due to outstanding fines",
    "details": {
      "department": "LIBRARY",
      "studentId": "uuid",
      "failureReasons": ["OVERDUE_BOOKS: 2 items", "OUTSTANDING_FINE: $25.00"],
      "suggestedAction": "Pay fines and return books",
      "timestamp": "2025-05-26T10:30:00Z"
    }
  }
}
```

## Testing Strategy

### Dual Testing Approach

The system employs both unit testing and property-based testing to ensure comprehensive coverage:

#### Unit Tests
- **Location**: `backend/src/tests/autoVerification.unit.test.js`
- **Focus**: Specific examples, edge cases, and error conditions
- **Coverage**:
  - Individual department verification engines
  - Database query error handling
  - Notification delivery mechanisms
  - Audit log creation and formatting
  - API endpoint validation and error responses

#### Property-Based Tests
- **Library**: **fast-check** (same as existing clearance system)
- **Location**: `backend/src/tests/autoVerification.property.test.js`
- **Configuration**: Each test runs minimum 100 iterations
- **Tagging Format**: Each property test includes the exact property text from the design document:
  ```
  // Feature: clearance-auto-verification, Property N: <property text>
  ```

### Test Implementation Guidelines

1. **Department Verification Tests**: Each department verifier has dedicated test suites with:
   - Generators for valid/invalid department records
   - Edge case scenarios (empty records, boundary values)
   - Performance tests with large datasets

2. **Integration Tests**: Test the interaction between components:
   - Auto-verification service calling department verifiers
   - Database transaction rollback scenarios
   - Real-time notification delivery
   - Cache invalidation and refresh

3. **Performance Tests**: For handling 4000+ students:
   - Bulk verification throughput measurements
   - Database query optimization verification
   - Memory usage monitoring during large operations
   - Concurrent access simulation

4. **Security Tests**: Role-based access control:
   - Department isolation verification
   - Audit log access restrictions
   - API endpoint authorization
   - Data leakage prevention

### Test Data Generation

Generators will produce:
- Arbitrary student records with varying department affiliations
- Department-specific data (library borrowings, financial transactions, etc.)
- Laptop security status distributions (OK, LOST, STOLEN)
- Verification criteria combinations (complete, incomplete, exceptional)
- User roles and department assignments
- Notification channel preferences

### Test Execution Strategy

1. **Isolation**: Each test runs in a database transaction that rolls back
2. **Parallelization**: Independent tests run in parallel where possible
3. **CI/CD Integration**: Tests run on every commit with performance benchmarks
4. **Monitoring**: Test execution times tracked to identify performance regressions

### Property-Based Test Examples

```javascript
// Example: Property 1 - Comprehensive Department Auto-Verification
test.prop([fc.uuid(), fc.constantFrom('REGISTRAR', 'LIBRARY', 'FINANCE', 'DORM', 'DISCIPLINE', 'AFFAIRS', 'DEPARTMENT', 'LAPTOP')])(
  'Feature: clearance-auto-verification, Property 1: Comprehensive Department Auto-Verification',
  async (studentId, departmentCode) => {
    // Setup test data for the specific department
    const testData = await generateDepartmentTestData(studentId, departmentCode);
    
    // Execute auto-verification
    const result = await autoVerificationService.verifyStudent(studentId, departmentCode);
    
    // Verify database queries were executed
    expect(databaseQueries).toHaveBeenMadeForDepartment(departmentCode);
    
    // Verify department-specific criteria were applied
    expect(result.verificationCriteria).toContainDepartmentSpecificChecks(departmentCode);
    
    // Verify result includes appropriate status
    expect(['AUTO_APPROVED', 'NEEDS_REVIEW', 'REJECTED', 'BLOCKED']).toContain(result.verificationStatus);
  }
);
```