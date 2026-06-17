import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import PDFDocument from 'pdfkit'
import pool from '../lib/db.js'
import { buildCertificateData as _buildCertificateData } from './certificate.utils.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const CERTIFICATES_DIR = path.join(__dirname, '../../uploads/certificates')
const SEAL_PATH = path.join(__dirname, '../../../frontend/public/brand/aastu-logo-stacked.png')

export class CertificateService {
  /**
   * Pure function — builds the structured data object for a certificate.
   * No side effects. Fully unit/property testable.
   *
   * @param {object} params
   * @param {string} params.studentName
   * @param {string} params.studentId
   * @param {string} params.department
   * @param {Date|string} params.completionDate
   * @returns {{ studentName: string, studentId: string, department: string, completionDate: string, title: string, universityName: string }}
   */
  buildCertificateData(params) {
    return _buildCertificateData(params)
  }

  /**
   * Generates the PDF certificate, saves it to disk, and updates the DB record.
   * Skips generation if certificateUrl is already set (idempotent).
   * Catches all errors internally — never throws to the caller.
   *
   * @param {object} params
   * @param {string} params.requestId
   * @param {string} params.studentName
   * @param {string} params.studentId
   * @param {string} params.department
   * @param {Date|string} params.completionDate
   * @returns {Promise<string|null>} The certificateUrl, or null on failure
   */
  async generateCertificate({ requestId, studentName, studentId, department, completionDate }) {
    try {
      // Idempotency check — return existing URL if already generated
      const { rows } = await pool.query(
        `SELECT "certificateUrl" FROM clearance_requests WHERE id = $1`,
        [requestId]
      )

      if (rows[0]?.certificateUrl) {
        return rows[0].certificateUrl
      }

      // Ensure the output directory exists
      fs.mkdirSync(CERTIFICATES_DIR, { recursive: true })

      const fileName = `${requestId}.pdf`
      const filePath = path.join(CERTIFICATES_DIR, fileName)
      const certificateUrl = `/uploads/certificates/${fileName}`

      // Build the data object
      const data = this.buildCertificateData({ studentName, studentId, department, completionDate })

      // Render the PDF to disk
      await this._renderPdf(filePath, data)

      // Persist the URL on the ClearanceRequest record
      await pool.query(
        `UPDATE clearance_requests SET "certificateUrl" = $1 WHERE id = $2`,
        [certificateUrl, requestId]
      )

      return certificateUrl
    } catch (err) {
      console.error('CERTIFICATE GENERATION ERROR:', err)
      return null
    }
  }

  /**
   * Internal helper — renders the PDFKit document to a file.
   * A4 page: 595 × 842 points.
   *
   * @param {string} filePath  Absolute path to write the PDF
   * @param {object} data      Output of buildCertificateData
   * @returns {Promise<void>}
   */
  async _renderPdf(filePath, data) {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 60 })
      const stream = fs.createWriteStream(filePath)

      doc.pipe(stream)

      stream.on('error', reject)
      stream.on('finish', resolve)

      // ── University seal (centered at top) ──────────────────────────────────
      const pageWidth = 595
      const sealWidth = 120
      const sealX = (pageWidth - sealWidth) / 2

      if (fs.existsSync(SEAL_PATH)) {
        doc.image(SEAL_PATH, sealX, 60, { width: sealWidth })
        doc.moveDown(6)
      } else {
        doc.moveDown(2)
      }

      // ── Title ──────────────────────────────────────────────────────────────
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .fillColor('#1a1a2e')
        .text(data.title, { align: 'center' })
        .moveDown(0.5)

      // Decorative line
      const lineY = doc.y
      doc
        .moveTo(80, lineY)
        .lineTo(515, lineY)
        .strokeColor('#c8a951')
        .lineWidth(2)
        .stroke()
        .moveDown(1.5)

      // ── Introductory text ──────────────────────────────────────────────────
      doc
        .fontSize(12)
        .font('Helvetica')
        .fillColor('#333333')
        .text('This is to certify that', { align: 'center' })
        .moveDown(0.8)

      // ── Student name ───────────────────────────────────────────────────────
      doc
        .fontSize(16)
        .font('Helvetica-Bold')
        .fillColor('#1a1a2e')
        .text(data.studentName, { align: 'center' })
        .moveDown(0.8)

      // ── Body fields ────────────────────────────────────────────────────────
      doc
        .fontSize(12)
        .font('Helvetica')
        .fillColor('#333333')
        .text('has successfully completed all clearance requirements.', { align: 'center' })
        .moveDown(1.5)

      // Labeled fields
      const labelX = 120
      const valueX = 280
      const fieldLineHeight = 28

      const fields = [
        { label: 'Student ID:', value: data.studentId },
        { label: 'Department:', value: data.department },
        { label: 'Completion Date:', value: data.completionDate },
      ]

      for (const field of fields) {
        const y = doc.y
        doc
          .fontSize(12)
          .font('Helvetica-Bold')
          .fillColor('#555555')
          .text(field.label, labelX, y, { continued: false, width: 150 })

        doc
          .fontSize(12)
          .font('Helvetica')
          .fillColor('#1a1a2e')
          .text(field.value, valueX, y, { width: 250 })

        doc.y = y + fieldLineHeight
      }

      doc.moveDown(3)

      // ── Footer ─────────────────────────────────────────────────────────────
      const footerY = 760
      doc
        .moveTo(80, footerY)
        .lineTo(515, footerY)
        .strokeColor('#c8a951')
        .lineWidth(1)
        .stroke()

      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .fillColor('#1a1a2e')
        .text(data.universityName, 80, footerY + 8, { align: 'center', width: 435 })

      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#666666')
        .text(
          'This certificate is an official document issued by the university. Any alteration renders it invalid.',
          80,
          footerY + 24,
          { align: 'center', width: 435 }
        )

      doc.end()
    })
  }
}

export const certificateService = new CertificateService()
