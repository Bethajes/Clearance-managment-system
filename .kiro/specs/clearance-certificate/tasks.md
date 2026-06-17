# Implementation Plan

- [x] 1. Install PDFKit and add certificateUrl to the schema
  - Run `npm install pdfkit` in the `backend` directory
  - Add `certificateUrl String?` field to the `ClearanceRequest` model in `backend/prisma/schema.prisma`
  - Create a new Prisma migration file at `backend/prisma/migrations/20260526000000_add_certificate_url/migration.sql` with `ALTER TABLE clearance_requests ADD COLUMN "certificateUrl" TEXT;`
  - Ensure `backend/uploads/certificates/` directory exists (add `fs.mkdirSync` call in `backend/src/index.js`)
  - _Requirements: 1.2, 1.3_

- [x] 2. Implement CertificateService
  - [x] 2.1 Create `backend/src/services/certificate.service.js` with `buildCertificateData` pure function
    - Accept `{ studentName, studentId, department, completionDate }` and return `{ studentName, studentId, department, completionDate, title, universityName }` where `completionDate` is formatted as "DD MMMM YYYY"
    - _Requirements: 5.1, 5.2, 5.3, 3.4_
  - [x] 2.2 Write property test — Property 1: buildCertificateData completeness
    - **Property 1: buildCertificateData completeness**
    - **Validates: Requirements 1.1, 3.3, 5.1, 5.3**
  - [x] 2.3 Write property test — Property 2: Completion date formatting
    - **Property 2: Completion date formatting**
    - **Validates: Requirements 3.4, 5.2**
  - [x] 2.4 Implement `generateCertificate` method
    - Check if `certificateUrl` already set on the request → return existing URL (idempotent)
    - Call `buildCertificateData` to assemble the data object
    - Call `_renderPdf` to write the PDF to `backend/uploads/certificates/<requestId>.pdf`
    - Update `ClearanceRequest.certificateUrl` via Prisma
    - Catch all errors internally, log them, and return null without re-throwing
    - _Requirements: 1.2, 1.3, 1.4, 1.5_
  - [x] 2.5 Write property test — Property 3: Idempotence of certificate generation
    - **Property 3: Idempotence of certificate generation**
    - **Validates: Requirements 1.5**
  - [x] 2.6 Implement `_renderPdf` method using PDFKit
    - A4 page (595 × 842 points)
    - Embed university seal image (`frontend/public/brand/aastu-logo-stacked.png`) centered at top
    - Render title "CLEARANCE COMPLETION CERTIFICATE"
    - Render student name, student ID, department, and completion date in labeled fields
    - Render footer with university name and authenticity statement
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 3. Integrate certificate generation into approveRequest
  - In `backend/src/controllers/clearance.controller.js`, after the transaction commits and `newRequestStatus === 'CLEARED'`, fetch the student's name, student ID, and department from the DB
  - Call `certificateService.generateCertificate(...)` as a fire-and-forget operation with `.catch(err => console.error('CERTIFICATE GENERATION ERROR:', err))`
  - _Requirements: 4.1, 4.2, 4.3_

- [x] 4. Implement getCertificate controller and route
  - [x] 4.1 Add `getCertificate` to `backend/src/controllers/clearance.controller.js`
    - Fetch the `ClearanceRequest` by `requestId`; return 404 if not found, status not CLEARED, or `certificateUrl` is null
    - If role is STUDENT, verify the request belongs to the authenticated student → 403 if not
    - If file is missing on disk despite non-null `certificateUrl`, call `generateCertificate` to regenerate
    - Serve the file with `res.download(filePath, ...)` setting `Content-Disposition: attachment; filename="clearance-certificate-<studentId>.pdf"`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - [x] 4.2 Write property test — Property 4: 404 for unavailable certificates
    - **Property 4: 404 for unavailable certificates**
    - **Validates: Requirements 2.2**
  - [x] 4.3 Write property test — Property 5: Student ownership enforcement on download
    - **Property 5: Student ownership enforcement on download**
    - **Validates: Requirements 2.3**
  - [x] 4.4 Register the new route in `backend/src/routes/clearance.routes.js`
    - Add `router.get('/certificate/:requestId', protect, allowRoles(...OFFICER_ROLES, 'STUDENT'), getCertificate)`
    - _Requirements: 2.1, 9.1, 9.2_

- [x] 5. Checkpoint — Ensure all tests pass, ask the user if questions arise.
