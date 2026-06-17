/**
 * Property-Based Tests — Performance & Indexing
 * Library: fast-check  |  Runner: Vitest
 *
 * Feature: clearance-auto-verification
 * Property 23: Database Index Utilization
 * Validates: Requirements 6.1
 */

import { describe, it } from 'vitest'
import pool from '../lib/db.js'

describe('Performance & Indexing Properties', () => {
  /**
   * Property 23: Database Index Utilization
   * Requirement 6.1: The system must use database indexes for all verification tables
   * to ensure sub-second response times for clearance status queries.
   */
  it('Property 23: Verification tables must have indexes on studentId and status', async () => {
    const verificationTables = [
      'library_records',
      'financial_transactions',
      'dormitory_inspections',
      'disciplinary_records',
      'service_obligations',
      'project_equipment',
      'verification_cache',
      'verification_audit_logs',
      'clearance_requests'
    ]

    for (const table of verificationTables) {
      // Query PostgreSQL catalog for indexes on this table
      const res = await pool.query(`
        SELECT
            t.relname as table_name,
            i.relname as index_name,
            a.attname as column_name
        FROM
            pg_class t,
            pg_class i,
            pg_index ix,
            pg_attribute a
        WHERE
            t.oid = ix.indrelid
            AND i.oid = ix.indexrelid
            AND a.attrelid = t.oid
            AND a.attnum = ANY(ix.indkey)
            AND t.relkind = 'r'
            AND t.relname = $1
      `, [table])

      const columnsWithIndexes = res.rows.map(row => row.column_name)
      
      // Every verification table must have an index on studentId (or equivalent)
      const studentIdColumn = table === 'clearance_approvals' ? 'requestId' : 'studentId'
      if (!columnsWithIndexes.includes(studentIdColumn)) {
        throw new Error(`Table ${table} is missing an index on ${studentIdColumn}`)
      }

      // Most verification tables should also have an index on status for common query patterns
      const tablesRequiringStatusIndex = [
        'library_records',
        'financial_transactions',
        'dormitory_inspections',
        'service_obligations',
        'project_equipment',
        'clearance_requests'
      ]

      if (tablesRequiringStatusIndex.includes(table) && !columnsWithIndexes.includes('status')) {
        throw new Error(`Table ${table} is missing an index on status`)
      }
    }
  })

  it('Property 24: Clearance approvals must have composite indexes for department queues', async () => {
    const table = 'clearance_approvals'
    const res = await pool.query(`
      SELECT
          i.relname as index_name,
          array_agg(a.attname ORDER BY array_position(ix.indkey, a.attnum)) as columns
      FROM
          pg_class t,
          pg_class i,
          pg_index ix,
          pg_attribute a
      WHERE
          t.oid = ix.indrelid
          AND i.oid = ix.indexrelid
          AND a.attrelid = t.oid
          AND a.attnum = ANY(ix.indkey)
          AND t.relkind = 'r'
          AND t.relname = $1
      GROUP BY i.relname
    `, [table])

    const hasCompositeIndex = res.rows.some(row => 
      row.columns.includes('departmentId') && row.columns.includes('status')
    )

    if (!hasCompositeIndex) {
      throw new Error(`Table ${table} is missing a composite index on (departmentId, status)`)
    }
  })

  it('Property 25: Department queue query performance must be sub-second', async () => {
    // This is a simple smoke test for query performance
    const start = Date.now()
    
    // Perform a typical department queue query (even if empty)
    await pool.query(`
      SELECT ca.*, cr."requestedAt"
      FROM clearance_approvals ca
      JOIN clearance_requests cr ON cr.id = ca."requestId"
      WHERE ca."departmentId" = $1 AND ca.status = 'PENDING'
      ORDER BY cr."requestedAt" ASC
      LIMIT 20
    `, ['some-uuid-or-placeholder'])
    
    const duration = Date.now() - start
    if (duration > 1000) {
      throw new Error(`Department queue query took too long: ${duration}ms`)
    }
  })
})
