# Requirements Document

## Introduction

The Clearance Completion Certificate Service automatically generates a PDF certificate when a student's ClearanceRequest reaches CLEARED status (all departments approved or skipped). The certificate is generated using PDFKit, stored on the server, and its URL is persisted on the ClearanceRequest record. Students can then download their certificate via an authenticated API endpoint. The service integrates with the existing Express.js backend, Prisma ORM, and JWT authentication middleware.

## Glossary

- **ClearanceRequest**: An existing record representing a student's overall clearance application, with lifecycle status PENDING, PARTIALLY_CLEARED, CLEARED, BLOCKED, or REJECTED.
- **ClearanceCertificate**: A PDF document generated when a ClearanceRequest reaches CLEARED status, containing the student's name, student ID, department, completion date, and the university seal.
- **CertificateURL**: A relative server path (e.g., `/uploads/certificates/<filename>.pdf`) stored on the ClearanceRequest record and returned to the client for download.
- **CertificateService**: The new backend service responsible for generating, storing, and serving ClearanceCertificates.
- **PDFKit**: The Node.js PDF generation library used to produce the certificate document.
- **UniversitySeal**: The AASTU logo image embedded in the certificate, sourced from `frontend/public/brand/aastu-logo-stacked.png`.
- **Student**: A User with role STUDENT who initiated the clearance request.
- **ClearanceStatus**: The `status` field on a ClearanceRequest; certificate generation is triggered only when this value is CLEARED.
- **JWT**: JSON Web Token used for stateless authentication, verified by the existing `protect` middleware.
- **Pool**: The existing `pg` connection pool exported from `backend/src/lib/db.js`.
- **Prisma**: The ORM client exported from `backend/src/lib/prisma.js`, used for database operations.

---

## Requirements

### Requirement 1

**User Story:** As a student, I want a PDF clearance certificate to be automatically generated when all departments approve my request, so that I receive proof of clearance without manual intervention.

#### Acceptance Criteria

1. WHEN a ClearanceRequest transitions to CLEARED status, THE CertificateService SHALL generate a PDF certificate containing the student's full name, student ID, department, completion date (formatted as "DD MMMM YYYY"), and the university seal image.
2. WHEN the PDF certificate is generated, THE CertificateService SHALL save the file to `backend/uploads/certificates/<requestId>.pdf` on the server filesystem.
3. WHEN the PDF certificate is saved, THE CertificateService SHALL update the ClearanceRequest record by setting a `certificateUrl` field to the relative path `/uploads/certificates/<requestId>.pdf`.
4. WHEN certificate generation fails due to a filesystem or rendering error, THE CertificateService SHALL log the error and leave the ClearanceRequest `certificateUrl` field as null, without affecting the CLEARED status already set.
5. WHEN a ClearanceRequest already has a non-null `certificateUrl`, THE CertificateService SHALL skip generation and return the existing URL without overwriting the file.

### Requirement 2

**User Story:** As a student, I want to download my clearance certificate, so that I can submit it to the relevant authorities.

#### Acceptance Criteria

1. WHEN a student sends a GET request to `/api/clearance/certificate/:requestId` with a valid JWT, THE CertificateService SHALL return the PDF file as a binary response with `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="clearance-certificate-<studentId>.pdf"`.
2. WHEN the ClearanceRequest status is not CLEARED or the `certificateUrl` is null, THE CertificateService SHALL return HTTP 404 with a descriptive message indicating the certificate is not yet available.
3. WHILE the authenticated user's role is STUDENT, THE CertificateService SHALL enforce that the `requestId` belongs to the authenticated student's own clearance request, returning HTTP 403 if it does not.
4. WHERE the authenticated user's role is ADMIN or any Officer role, THE CertificateService SHALL allow certificate download for any student's request without the ownership restriction.
5. WHEN the certificate file is not found on the filesystem despite a non-null `certificateUrl`, THE CertificateService SHALL attempt to regenerate the certificate and return it, logging a warning about the missing file.

### Requirement 3

**User Story:** As a developer, I want the certificate PDF to follow a consistent, professional layout, so that the document is recognizable as an official AASTU document.

#### Acceptance Criteria

1. THE CertificateService SHALL render the university seal image centered at the top of the certificate page.
2. THE CertificateService SHALL render the title "CLEARANCE COMPLETION CERTIFICATE" in a prominent font below the seal.
3. THE CertificateService SHALL render the student's full name, student ID, and department in clearly labeled fields in the body of the certificate.
4. THE CertificateService SHALL render the completion date in the format "DD MMMM YYYY" (e.g., "26 May 2026").
5. THE CertificateService SHALL render a footer containing the university name "Addis Ababa Science and Technology University" and a statement of authenticity.
6. THE CertificateService SHALL produce the certificate on A4 page dimensions (595 × 842 points).

### Requirement 4

**User Story:** As a developer, I want the certificate generation to be integrated into the existing clearance approval flow, so that no manual step is required to produce the certificate.

#### Acceptance Criteria

1. WHEN the `processDepartmentApproval` method in `ClearanceService` sets the ClearanceRequest status to CLEARED, THE ClearanceService SHALL invoke the CertificateService to generate the certificate as a non-blocking background operation.
2. WHEN the certificate generation is invoked, THE ClearanceService SHALL pass the ClearanceRequest id, student name, student ID, student department, and completion date to the CertificateService.
3. WHEN the certificate generation background operation throws an unhandled error, THE ClearanceService SHALL catch the error, log it, and continue without re-throwing, so the approval response is unaffected.

### Requirement 5

**User Story:** As a developer, I want the certificate PDF to be parseable and round-trippable, so that the content can be verified programmatically.

#### Acceptance Criteria

1. THE CertificateService SHALL expose a `buildCertificateData` pure function that accepts student name, student ID, department, and completion date and returns a structured data object containing all fields required to render the certificate.
2. WHEN `buildCertificateData` is called with valid inputs, THE CertificateService SHALL return an object where the `completionDate` field is a string formatted as "DD MMMM YYYY".
3. WHEN `buildCertificateData` is called with valid inputs, THE CertificateService SHALL return an object where all required fields (`studentName`, `studentId`, `department`, `completionDate`, `title`, `universityName`) are present and non-empty strings.
