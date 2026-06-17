# Design Document — Clearance Completion Certificate Service

## Overview

The Clearance Completion Certificate Service adds automatic PDF certificate generation to the existing Clearance Management System. When a `ClearanceRequest` transitions to `CLEARED` status (all department approvals resolved), the service generates an A4 PDF certificate using PDFKit, saves it to `backend/uploads/certificates/`, persists the URL on the `ClearanceRequest` record, and exposes a download endpoint for students and staff.

The implementation adds:
- A new `CertificateService` class in `backend/src/services/certificate.service.js`
- A new `getCertificate` controller function in `backend/src/controllers/clearance.controller.js`
- A new route `GET /api/clearance/certificate/:requestId` in `backend/src/routes/clearance.routes.js`
- A Prisma migration adding `certificateUrl String?` to `ClearanceRequest`
- Integration hook in `clearance.controller.js` `approveRequest` when status becomes `CLEARED`

---

## Architecture

```
approveRequest (controller)
      │
      │ status === 'CLEARED'
      ▼
CertificateService.generateCertificate(params)   ← non-blocking (fire-and-forget)
      │
      ├── buildCertificateData(...)  ← pure function, testable
      │
      ├── PDFKit → write to backend/uploads/certificates/<requestId>.pdf
      │
      └── prisma.clearanceRequest.update({ certificateUrl })
      
GET /api/clearance/certificate/:requestId
      │
      ▼
getCertificate (controller)
      │
      ├── ownership check (STUDENT role)
      ├── status/certificateUrl check → 404
      ├── file exists check → regenerate if missing
      └── res.download(filePath)
```

---

## Components and Interfaces

### New Route

| Method | Path | Roles | Controller function |
|--------|------|-------|---------------------|
| GET | `/certificate/:requestId` | STUDENT, all Officers, ADMIN | `getCertificate` |

Added to `clearance.routes.js` alongside existing routes.

### CertificateService (`backend/src/services/certificate.service.js`)

```js
export class CertificateService {
  /**
   * Pure function — builds the structured data object for a certificate.
   * No side effects. Fully unit/property testable.
   */
  buildCertificateData({ studentName, studentId, department, completionDate })
  // Returns: { studentName, studentId, department, completionDate, title, universityName }
  // completionDate is formatted as "DD MMMM YYYY"

  /**
   * Generates the PDF, saves it to disk, and updates the DB record.
   * Returns the certificateUrl string.
   * Skips generation if certificateUrl already set on the request.
   */
  async generateCertificate({ requestId, studentName, studentId, department, completionDate })
  // Returns: string (certificateUrl)

  /**
   * Internal helper — renders the PDFKit document to a file.
   */
  async _renderPdf(filePath, data)
}

export const certificateService = new CertificateService()
```

### Controller addition (`clearance.controller.js`)

```js
// New export
export const getCertificate = async (req, res) => { ... }

// Modified: approveRequest — after COMMIT, if newRequestStatus === 'CLEARED':
certificateService.generateCertificate({ requestId, studentName, studentId, department, completionDate })
  .catch(err => console.error('CERTIFICATE GENERATION ERROR:', err))
```

---

## Data Models

### Schema change — `ClearanceRequest`

Add one nullable field:

```prisma
certificateUrl  String?   // e.g. "/uploads/certificates/<requestId>.pdf"
```

This requires a new Prisma migration.

### File storage

Certificates are stored at:
```
backend/uploads/certificates/<requestId>.pdf
```

The directory is created at startup if it does not exist (using `fs.mkdirSync` with `{ recursive: true }`).

The `certificateUrl` stored in the DB is the relative path `/uploads/certificates/<requestId>.pdf`, which the Express static middleware already serves from `backend/uploads/`.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Property 1: buildCertificateData completeness
*For any* valid combination of student name, student ID, department, and completion date, calling `buildCertificateData` should return an object where all required fields (`studentName`, `studentId`, `department`, `completionDate`, `title`, `universityName`) are present and non-empty strings.
**Validates: Requirements 1.1, 3.3, 5.1, 5.3**

Property 2: Completion date formatting
*For any* valid JavaScript `Date` object passed as `completionDate`, the `completionDate` field in the returned data object should be a string matching the pattern `DD MMMM YYYY` (e.g., "26 May 2026") — a 1-or-2-digit day, a full month name, and a 4-digit year.
**Validates: Requirements 3.4, 5.2**

Property 3: Idempotence of certificate generation
*For any* `ClearanceRequest` that already has a non-null `certificateUrl`, calling `generateCertificate` should return the existing URL unchanged and not overwrite the file on disk.
**Validates: Requirements 1.5**

Property 4: 404 for unavailable certificates
*For any* `ClearanceRequest` whose status is not `CLEARED` or whose `certificateUrl` is null, a GET request to `/api/clearance/certificate/:requestId` should return HTTP 404.
**Validates: Requirements 2.2**

Property 5: Student ownership enforcement on download
*For any* authenticated user with role `STUDENT` and any `requestId` that does not belong to that student's own clearance request, a GET request to `/api/clearance/certificate/:requestId` should return HTTP 403.
**Validates: Requirements 2.3**

---

## Error Handling

| Scenario | Behaviour |
|----------|-----------|
| Certificate generation filesystem error | Log error, leave `certificateUrl` null, do not affect `CLEARED` status |
| Certificate generation called on already-certified request | Return existing URL immediately (idempotent) |
| Download requested for non-CLEARED request | HTTP 404 with descriptive message |
| Download requested by wrong student | HTTP 403 |
| File missing on disk despite non-null `certificateUrl` | Regenerate certificate, then serve |
| PDFKit render error | Caught in `generateCertificate`, logged, `certificateUrl` stays null |

All errors in `generateCertificate` are caught internally and logged with `console.error('CERTIFICATE GENERATION ERROR:', err)`. The function never throws to its caller.

---

## Testing Strategy

### Property-Based Testing

Library: **fast-check** (already installed as a dev dependency)

Each property-based test runs a minimum of 100 iterations. Tests live in `backend/src/tests/clearance-certificate.property.test.js`.

Tests are tagged using the format:
```
// Feature: clearance-certificate, Property N: <property text>
```

Generators:
- `fc.string({ minLength: 1 })` for student name, student ID, department
- `fc.date()` for completion date (any valid JS Date)
- `fc.uuid()` for request IDs

### Unit Tests

Unit tests live in `backend/src/tests/clearance-certificate.unit.test.js` and cover:
- `buildCertificateData` with specific known inputs
- `getCertificate` controller returning 404 when status is not CLEARED
- `getCertificate` controller returning 403 when student accesses another student's certificate
- File regeneration path when file is missing

### Dual Testing Approach

- Unit tests verify specific examples and edge cases (missing file, wrong student, non-CLEARED status)
- Property tests verify universal properties across all valid inputs (data completeness, date formatting, idempotence, access control)
- Together they provide comprehensive coverage of the certificate service
