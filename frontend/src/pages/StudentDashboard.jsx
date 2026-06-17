import { useState, useEffect, useCallback } from 'react'
import API from '../api/axios'
import { buildPhotoUrl } from '../utils/photoUrl'
import { useAuth } from '../context/AuthContext'
import { useSocket } from '../context/SocketContext'
import AASTUHeader from '../components/AASTUHeader'
import AASTUFooter from '../components/AASTUFooter'

// ── Clearance helpers ─────────────────────────────────────────────────────────

const DEPT_ICONS = {
  REGISTRAR: '🎓', LIBRARY: '📚', FINANCE: '💰',
  DORMITORY: '🏠', STUDENT_AFFAIRS: '🏛️', LAPTOP_SECURITY: '💻',
}

function clearanceStatusStyle(status) {
  switch (status) {
    case 'CLEARED':           return { backgroundColor: '#e6ffed', color: '#2e7d32' }
    case 'PARTIALLY_CLEARED': return { backgroundColor: '#e8f0fe', color: '#0033A0' }
    case 'REJECTED':          return { backgroundColor: '#fff0f0', color: '#c62828' }
    case 'BLOCKED':           return { backgroundColor: '#fff3e0', color: '#e65100' }
    default:                  return { backgroundColor: '#fff8e1', color: '#e65100' }
  }
}

function clearanceStatusLabel(status) {
  switch (status) {
    case 'CLEARED':           return '✅ Cleared'
    case 'PARTIALLY_CLEARED': return '🔄 In Progress'
    case 'REJECTED':          return '❌ Rejected'
    case 'BLOCKED':           return '🚫 Blocked'
    case 'PENDING':           return '⏳ Pending'
    default:                  return status
  }
}

function approvalDotStyle(status) {
  switch (status) {
    case 'APPROVED': return { backgroundColor: '#4caf50' }
    case 'HOLD':     return { backgroundColor: '#ff9800' }
    case 'REJECTED': return { backgroundColor: '#f44336' }
    case 'SKIPPED':  return { backgroundColor: '#9e9e9e' }
    default:         return { backgroundColor: '#ffc107' }
  }
}

function verificationBadgeStyle(status) {
  switch (status) {
    case 'VERIFIED': return { backgroundColor: '#e6ffed', color: '#2e7d32' }
    case 'BLOCKED':  return { backgroundColor: '#fff0f0', color: '#c62828' }
    default:         return { backgroundColor: '#fff8e1', color: '#e65100' }
  }
}

function verificationBadgeLabel(status) {
  switch (status) {
    case 'VERIFIED': return '✅ Verified'
    case 'BLOCKED':  return '🚫 Blocked'
    default:         return '⏳ Pending Verification'
  }
}

export default function StudentDashboard() {
  const { user } = useAuth()
  const { socket } = useSocket()
  const [laptops, setLaptops] = useState([])
  const [form, setForm] = useState({ serialNumber: '', brand: '', model: '', photo: null })
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [qrImage, setQrImage] = useState(null)
  const [qrCodeNumber, setQrCodeNumber] = useState('')
  const [photoPreview, setPhotoPreview] = useState(null)
  const [regenerating, setRegenerating] = useState(null)
  const [regenResult, setRegenResult] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [editLoading, setEditLoading] = useState(false)
  const [editError, setEditError] = useState('')
  const [editPhotoPreview, setEditPhotoPreview] = useState(null)

  // ── Clearance state ──
  const [clearance, setClearance] = useState(null)
  const [clearanceHistory, setClearanceHistory] = useState([])
  const [clearanceLoading, setClearanceLoading] = useState(true)
  const [clearanceError, setClearanceError] = useState('')
  const [clearanceSuccess, setClearanceSuccess] = useState('')
  const [initiating, setInitiating] = useState(false)

  useEffect(() => { fetchLaptops() }, [])

  const fetchLaptops = async () => {
    try {
      const res = await API.get('/laptops/my')
      setLaptops(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const fetchClearance = useCallback(async () => {
    const studentId = user?.studentId
    if (!studentId) { setClearanceLoading(false); return }
    setClearanceLoading(true)
    setClearanceError('')
    try {
      const res = await API.get(`/clearance/status/${studentId}`)
      setClearance(res.data.clearanceRequest ?? res.data)
      setClearanceHistory(res.data.history ?? [])
    } catch (err) {
      if (err.response?.status === 404) {
        setClearance(null)
        setClearanceHistory([])
      } else {
        setClearanceError(err.response?.data?.message || 'Failed to load clearance status.')
      }
    } finally {
      setClearanceLoading(false)
    }
  }, [user?.studentId])

  useEffect(() => { fetchClearance() }, [fetchClearance])

  useEffect(() => {
    if (!socket || !user?.studentId) return

    socket.emit('clearance:subscribe', { studentId: user.studentId })

    socket.on('verification:started', () => {
      setClearanceSuccess('Verification process started...')
    })

    socket.on('verification:status-changed', (data) => {
      setClearance(prev => {
        if (!prev || prev.id !== data.requestId) return prev
        const updatedApprovals = (prev.approvals ?? []).map(a =>
          a.id === data.approvalId ? { ...a, status: data.status, verificationStatus: data.verificationStatus } : a
        )
        return { ...prev, approvals: updatedApprovals }
      })
    })

    socket.on('verification:completed', () => {
      setClearanceSuccess('Verification process completed.')
      fetchClearance()
    })

    socket.on('notification:new', (data) => {
      setClearanceSuccess(data.title + ': ' + data.body)
    })

    return () => {
      socket.emit('clearance:unsubscribe', { studentId: user.studentId })
      socket.off('verification:started')
      socket.off('verification:status-changed')
      socket.off('verification:completed')
      socket.off('notification:new')
    }
  }, [socket, user?.studentId, fetchClearance])

  const handleInitiateClearance = async () => {
    setInitiating(true)
    setClearanceError('')
    setClearanceSuccess('')
    try {
      await API.post('/clearance/initiate')
      setClearanceSuccess('Clearance request submitted successfully.')
      fetchClearance()
    } catch (err) {
      setClearanceError(err.response?.data?.message || 'Failed to initiate clearance request.')
    } finally {
      setInitiating(false)
    }
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setSuccess('')
    setQrImage(null)
    setQrCodeNumber('')
    try {
      const formData = new FormData()
      formData.append('serialNumber', form.serialNumber)
      formData.append('brand', form.brand)
      formData.append('model', form.model)
      if (form.photo) formData.append('photo', form.photo)
      const res = await API.post('/laptops/register', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setSuccess('Laptop registered successfully!')
      setQrImage(res.data.qrImage)
      setQrCodeNumber(res.data.qrCodeNumber)
      setForm({ serialNumber: '', brand: '', model: '', photo: null })
      setPhotoPreview(null)
      fetchLaptops()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to register laptop')
    } finally {
      setLoading(false)
    }
  }

  const handleRegenerateCode = async (laptopId) => {
    setRegenerating(laptopId)
    try {
      const res = await API.post(`/laptops/${laptopId}/regenerate-code`)
      setRegenResult(prev => ({ ...prev, [laptopId]: res.data }))
      fetchLaptops()
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to regenerate code')
    } finally {
      setRegenerating(null)
    }
  }

  const startEdit = (laptop) => {
    setEditingId(laptop.id)
    setEditForm({ serialNumber: laptop.serial_number, brand: laptop.brand, model: laptop.model, photo: null })
    setEditPhotoPreview(null)
    setEditError('')
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditPhotoPreview(null)
    setEditError('')
  }

  const handleEdit = async (e) => {
    e.preventDefault()
    setEditLoading(true)
    setEditError('')
    try {
      const formData = new FormData()
      formData.append('serialNumber', editForm.serialNumber)
      formData.append('brand', editForm.brand)
      formData.append('model', editForm.model)
      if (editForm.photo) formData.append('photo', editForm.photo)
      await API.put(`/laptops/${editingId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setEditingId(null)
      setEditPhotoPreview(null)
      fetchLaptops()
    } catch (err) {
      setEditError(err.response?.data?.message || 'Failed to update laptop')
    } finally {
      setEditLoading(false)
    }
  }

  return (
    <div style={styles.container}>
      <AASTUHeader subtitle="Student Portal" />

      <div style={styles.main} className="fade-in">
        <div style={styles.content}>

          {/* ── Register form ── */}
          <div style={styles.card}>
            <h2 style={styles.cardTitle}>Register a Laptop</h2>
            {error && <div style={styles.error}>{error}</div>}
            {success && <div style={styles.success}>{success}</div>}

            <form onSubmit={handleRegister}>
              <div style={styles.field}>
                <label style={styles.label}>Serial Number</label>
                <input style={styles.input} placeholder="e.g. SN-DELL-001"
                  value={form.serialNumber}
                  onChange={e => setForm({ ...form, serialNumber: e.target.value })} required />
              </div>
              <div style={styles.row}>
                <div style={{ ...styles.field, flex: 1 }}>
                  <label style={styles.label}>Brand</label>
                  <input style={styles.input} placeholder="e.g. Dell"
                    value={form.brand}
                    onChange={e => setForm({ ...form, brand: e.target.value })} required />
                </div>
                <div style={{ ...styles.field, flex: 1 }}>
                  <label style={styles.label}>Model</label>
                  <input style={styles.input} placeholder="e.g. Latitude 5520"
                    value={form.model}
                    onChange={e => setForm({ ...form, model: e.target.value })} required />
                </div>
              </div>
              <div style={styles.field}>
                <label style={styles.label}>Laptop Photo (Mandatory)</label>
                <input type="file" accept="image/*" style={styles.fileInput}
                  onChange={(e) => {
                    const file = e.target.files[0]
                    if (file) { setForm({ ...form, photo: file }); setPhotoPreview(URL.createObjectURL(file)) }
                  }} />
                {photoPreview && (
                  <div style={styles.photoPreview}>
                    <img src={photoPreview} alt="Preview" style={styles.previewImage} />
                    <button type="button" style={styles.removePhotoBtn}
                      onClick={() => { setForm({ ...form, photo: null }); setPhotoPreview(null) }}>
                      Remove
                    </button>
                  </div>
                )}
              </div>
              <button style={styles.button} type="submit" disabled={loading}>
                {loading ? 'Registering...' : 'Register Laptop'}
              </button>
            </form>

            {qrImage && (
              <div style={styles.qrContainer}>
                <p style={styles.qrText}>📱 Print this QR code and stick it on your laptop</p>
                <img src={qrImage} alt="QR Code" style={styles.qrImage} />
                <div style={styles.numberBox}>
                  <div style={styles.numberLabel}>📢 If scanner doesn't work, tell guard this number:</div>
                  <div style={styles.bigNumber}>{qrCodeNumber}</div>
                  <div style={styles.numberHint}>Guard can type these 8 digits into the system</div>
                </div>
                <a href={qrImage} download="laptop-qr.png">
                  <button style={styles.downloadBtn}>Download QR Code</button>
                </a>
              </div>
            )}
          </div>

          {/* ── My Laptops ── */}
          <div style={styles.card}>
            <h2 style={styles.cardTitle}>My Laptops ({laptops.length})</h2>
            {laptops.length === 0 ? (
              <p style={styles.empty}>No laptops registered yet.</p>
            ) : (
              laptops.map(laptop => (
                <div key={laptop.id}>
                  {/* ── Laptop row ── */}
                  <div style={styles.laptopItem}>
                    <div style={styles.laptopPhotoWrap}>
                      {laptop.photo_url
                        ? <img src={buildPhotoUrl(laptop.photo_url)} alt={laptop.brand} style={styles.laptopPhoto} />
                        : <div style={styles.noPhoto}>📷</div>}
                    </div>

                    <div style={styles.laptopInfo}>
                      <span style={styles.laptopName}>{laptop.brand} {laptop.model}</span>
                      <span style={styles.laptopSerial}>Serial: {laptop.serial_number}</span>
                      {regenResult[laptop.id] ? (
                        <div style={styles.regenBox}>
                          <span style={styles.laptopCode}>New Code: {regenResult[laptop.id].qrCodeNumber}</span>
                          <img src={regenResult[laptop.id].qrImage} alt="QR" style={styles.miniQr} />
                          <a href={regenResult[laptop.id].qrImage} download="laptop-qr.png" style={styles.dlLink}>Download QR</a>
                        </div>
                      ) : (
                        laptop.qr_code && <span style={styles.laptopCode}>Code: {laptop.qr_code}</span>
                      )}
                      <div style={styles.actionRow}>
                        <button style={styles.regenBtn}
                          onClick={() => handleRegenerateCode(laptop.id)}
                          disabled={regenerating === laptop.id}>
                          {regenerating === laptop.id ? 'Regenerating...' : '🔄 Lost code? Get new one'}
                        </button>
                        <button style={styles.editBtn}
                          onClick={() => editingId === laptop.id ? cancelEdit() : startEdit(laptop)}>
                          {editingId === laptop.id ? '✕ Cancel' : '✏️ Edit Laptop'}
                        </button>
                      </div>
                    </div>

                    <div style={styles.badgeGroup}>
                      <span style={{ ...styles.badge, ...verificationBadgeStyle(laptop.verification_status) }}>
                        {verificationBadgeLabel(laptop.verification_status)}
                      </span>
                      <span style={{
                        ...styles.badge,
                        backgroundColor: laptop.is_in_campus ? '#e6ffed' : '#fff0f0',
                        color: laptop.is_in_campus ? '#2e7d32' : '#c62828',
                      }}>
                        {laptop.is_in_campus ? '✅ On Campus' : '🏠 Off Campus'}
                      </span>
                    </div>
                  </div>

                  {/* ── Inline edit form ── */}
                  {editingId === laptop.id && (
                    <div style={styles.editPanel}>
                      <p style={styles.editWarning}>
                        ⚠️ Editing this laptop will reset its verification status to <strong>Pending</strong>. A guard will need to re-verify it before campus entry is allowed.
                      </p>
                      {editError && <div style={styles.error}>{editError}</div>}
                      <form onSubmit={handleEdit}>
                        <div style={styles.row}>
                          <div style={{ ...styles.field, flex: 1 }}>
                            <label style={styles.label}>Serial Number</label>
                            <input style={styles.input} value={editForm.serialNumber}
                              onChange={e => setEditForm({ ...editForm, serialNumber: e.target.value })} required />
                          </div>
                          <div style={{ ...styles.field, flex: 1 }}>
                            <label style={styles.label}>Brand</label>
                            <input style={styles.input} value={editForm.brand}
                              onChange={e => setEditForm({ ...editForm, brand: e.target.value })} required />
                          </div>
                          <div style={{ ...styles.field, flex: 1 }}>
                            <label style={styles.label}>Model</label>
                            <input style={styles.input} value={editForm.model}
                              onChange={e => setEditForm({ ...editForm, model: e.target.value })} required />
                          </div>
                        </div>
                        <div style={styles.field}>
                          <label style={styles.label}>Replace Photo (optional)</label>
                          <input type="file" accept="image/*" style={styles.fileInput}
                            onChange={(e) => {
                              const file = e.target.files[0]
                              if (file) { setEditForm({ ...editForm, photo: file }); setEditPhotoPreview(URL.createObjectURL(file)) }
                            }} />
                          {editPhotoPreview && (
                            <div style={styles.photoPreview}>
                              <img src={editPhotoPreview} alt="Preview" style={styles.previewImage} />
                            </div>
                          )}
                        </div>
                        <div style={styles.editActions}>
                          <button type="submit" style={styles.saveBtn} disabled={editLoading}>
                            {editLoading ? 'Saving...' : '💾 Save Changes'}
                          </button>
                          <button type="button" style={styles.cancelBtn} onClick={cancelEdit}>
                            Cancel
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* ── Clearance Status ── */}
          <div style={styles.card}>
            <h2 style={styles.cardTitle}>Academic Clearance</h2>

            {clearanceError && <div style={styles.error}>{clearanceError}</div>}
            {clearanceSuccess && <div style={styles.success}>{clearanceSuccess}</div>}

            {clearanceLoading ? (
              <p style={styles.empty}>Loading clearance status…</p>
            ) : clearance ? (
              <div>
                {/* Status row */}
                <div style={styles.clearanceHeader}>
                  <div>
                    <span style={{ ...styles.badge, ...clearanceStatusStyle(clearance.status) }}>
                      {clearanceStatusLabel(clearance.status)}
                    </span>
                    {clearance.blocked && (
                      <span style={{ ...styles.badge, backgroundColor: '#fff3e0', color: '#e65100', marginLeft: '8px' }}>
                        🚫 Laptop Blocked
                      </span>
                    )}
                  </div>
                  <span style={styles.clearanceMeta}>
                    {clearance.requestType}{clearance.academicYear ? ` · ${clearance.academicYear}` : ''}
                  </span>
                </div>

                {/* Progress bar */}
                <div style={styles.progressWrap}>
                  <div style={styles.progressLabelRow}>
                    <span style={styles.progressLabel}>Progress</span>
                    <span style={styles.progressPct}>{clearance.progressPercentage ?? 0}%</span>
                  </div>
                  <div style={styles.progressTrack}>
                    <div style={{
                      ...styles.progressFill,
                      width: `${clearance.progressPercentage ?? 0}%`,
                      backgroundColor: (clearance.progressPercentage ?? 0) === 100 ? '#4caf50'
                        : (clearance.progressPercentage ?? 0) > 50 ? '#0033A0' : '#ffc107',
                    }} />
                  </div>
                </div>

                {/* Department approvals */}
                {(clearance.approvals ?? []).length > 0 && (
                  <div style={styles.deptGrid}>
                    {(clearance.approvals ?? []).map(approval => {
                      const code = approval.departmentCode || approval.department_code || ''
                      const name = approval.departmentName || approval.department_name || code
                      return (
                        <div key={approval.id} style={{
                          ...styles.deptCard,
                          borderColor: approval.status === 'APPROVED' ? '#a5d6a7'
                            : approval.status === 'HOLD' ? '#ffcc80'
                            : approval.status === 'REJECTED' ? '#ef9a9a'
                            : approval.status === 'SKIPPED' ? '#e0e0e0' : '#ffe082',
                          backgroundColor: approval.status === 'APPROVED' ? '#f1fff4'
                            : approval.status === 'HOLD' ? '#fff3e0'
                            : approval.status === 'REJECTED' ? '#fff5f5'
                            : approval.status === 'SKIPPED' ? '#fafafa' : '#fffde7',
                        }}>
                          <span style={styles.deptIcon}>{DEPT_ICONS[code] || '🏢'}</span>
                          <div style={styles.deptInfo}>
                            <span style={styles.deptName}>{name}</span>
                            {approval.comment && (
                              <span style={styles.deptComment}>"{approval.comment}"</span>
                            )}
                          </div>
                          <span style={{ ...styles.approvalDot, ...approvalDotStyle(approval.status) }} />
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Past clearances */}
                {clearanceHistory.length > 0 && (
                  <div style={{ marginTop: '20px' }}>
                    <p style={styles.historyTitle}>Past Clearances</p>
                    {clearanceHistory.map(req => (
                      <div key={req.id} style={styles.historyItem}>
                        <div>
                          <span style={styles.historyType}>{req.requestType || 'Clearance'}</span>
                          {req.academicYear && <span style={styles.historyYear}> · {req.academicYear}</span>}
                          <p style={styles.historyDate}>{new Date(req.requestedAt).toLocaleDateString()}</p>
                        </div>
                        <span style={{ ...styles.badge, ...clearanceStatusStyle(req.status) }}>
                          {clearanceStatusLabel(req.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <p style={styles.empty}>No active clearance request.</p>
                <button style={styles.button} onClick={handleInitiateClearance} disabled={initiating}>
                  {initiating ? 'Submitting…' : '+ Initiate Clearance Request'}
                </button>
              </div>
            )}
          </div>

        </div>
      </div>

      <AASTUFooter />
    </div>
  )
}

const styles = {
  container: { minHeight: '100vh', backgroundColor: '#f5f7fa', display: 'flex', flexDirection: 'column' },
  main: { flex: 1, display: 'flex', flexDirection: 'column' },
  content: { maxWidth: '900px', margin: '32px auto', padding: '0 20px', display: 'flex', flexDirection: 'column', gap: '24px', flex: 1 },
  card: { backgroundColor: '#fff', borderRadius: '16px', padding: '32px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' },
  cardTitle: { margin: '0 0 24px', fontSize: '20px', fontWeight: '700', color: '#0033A0', borderLeft: '4px solid #FFD700', paddingLeft: '16px' },
  error: { backgroundColor: '#fff0f0', color: '#e53e3e', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px', fontSize: '14px' },
  success: { backgroundColor: '#e8f5e9', color: '#2e7d32', padding: '12px 16px', borderRadius: '10px', marginBottom: '20px', fontSize: '14px' },
  field: { marginBottom: '16px' },
  row: { display: 'flex', gap: '16px' },
  label: { display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '600', color: '#333' },
  input: { width: '100%', padding: '12px 16px', borderRadius: '10px', border: '2px solid #e0e0e0', fontSize: '14px', outline: 'none', boxSizing: 'border-box' },
  fileInput: { width: '100%', padding: '10px', borderRadius: '10px', border: '2px solid #e0e0e0', fontSize: '14px' },
  button: { width: '100%', padding: '14px', background: 'linear-gradient(135deg, #0033A0 0%, #002080 100%)', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '16px', fontWeight: '600', cursor: 'pointer', marginTop: '8px' },
  qrContainer: { marginTop: '24px', textAlign: 'center', padding: '24px', backgroundColor: '#f8f9fa', borderRadius: '12px' },
  qrText: { margin: '0 0 16px', fontSize: '14px', color: '#555' },
  qrImage: { width: '200px', height: '200px', display: 'block', margin: '0 auto 16px' },
  downloadBtn: { padding: '10px 24px', background: 'linear-gradient(135deg, #0033A0 0%, #002080 100%)', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '14px', fontWeight: '600' },
  empty: { color: '#888', fontSize: '14px', textAlign: 'center', padding: '40px 0' },
  laptopItem: { display: 'flex', alignItems: 'center', padding: '16px', backgroundColor: '#f8f9fa', borderRadius: '12px', marginBottom: '8px' },
  laptopPhotoWrap: { marginRight: '16px', flexShrink: 0 },
  laptopPhoto: { width: '60px', height: '60px', objectFit: 'cover', borderRadius: '10px' },
  noPhoto: { width: '60px', height: '60px', borderRadius: '10px', backgroundColor: '#e0e0e0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px' },
  laptopInfo: { display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 },
  laptopName: { fontSize: '16px', fontWeight: '600', color: '#0033A0' },
  laptopSerial: { fontSize: '13px', color: '#666' },
  laptopCode: { fontSize: '12px', color: '#f57c00', fontFamily: 'monospace', fontWeight: 'bold' },
  actionRow: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' },
  regenBtn: { padding: '6px 12px', backgroundColor: '#fff8e1', color: '#e65100', border: '1px solid #FFD700', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  editBtn: { padding: '6px 12px', backgroundColor: '#e8f0fe', color: '#0033A0', border: '1px solid #0033A0', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  badgeGroup: { display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end', flexShrink: 0 },
  badge: { padding: '6px 14px', borderRadius: '20px', fontSize: '12px', fontWeight: '600' },
  regenBox: { display: 'flex', flexDirection: 'column', gap: '4px' },
  miniQr: { width: '80px', height: '80px' },
  dlLink: { fontSize: '11px', color: '#0033A0' },
  numberBox: { marginTop: '20px', padding: '20px', backgroundColor: '#fff8e1', borderRadius: '12px', textAlign: 'center', border: '2px solid #FFD700' },
  numberLabel: { fontSize: '13px', color: '#e65100', marginBottom: '12px', fontWeight: '500' },
  bigNumber: { fontSize: '56px', fontWeight: 'bold', fontFamily: 'monospace', backgroundColor: '#fff', padding: '20px', borderRadius: '12px', letterSpacing: '8px', color: '#0033A0', marginBottom: '10px' },
  numberHint: { fontSize: '12px', color: '#666' },
  photoPreview: { marginTop: '12px', textAlign: 'center' },
  previewImage: { maxWidth: '200px', maxHeight: '200px', borderRadius: '10px', marginBottom: '8px' },
  removePhotoBtn: { padding: '6px 14px', backgroundColor: '#ff4444', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' },
  editPanel: { backgroundColor: '#f0f4ff', border: '1px solid #c5d3f5', borderRadius: '12px', padding: '20px', marginBottom: '12px' },
  editWarning: { backgroundColor: '#fff8e1', border: '1px solid #FFD700', borderRadius: '8px', padding: '12px 16px', fontSize: '13px', color: '#7a5c00', marginBottom: '16px' },
  editActions: { display: 'flex', gap: '12px' },
  saveBtn: { padding: '10px 24px', background: 'linear-gradient(135deg, #0033A0 0%, #002080 100%)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  cancelBtn: { padding: '10px 24px', backgroundColor: '#fff', color: '#666', border: '1px solid #ccc', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  // clearance
  clearanceHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' },
  clearanceMeta: { fontSize: '13px', color: '#888' },
  progressWrap: { marginBottom: '20px' },
  progressLabelRow: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' },
  progressLabel: { fontSize: '13px', color: '#666' },
  progressPct: { fontSize: '13px', fontWeight: '700', color: '#333' },
  progressTrack: { width: '100%', height: '10px', backgroundColor: '#e0e0e0', borderRadius: '99px', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: '99px', transition: 'width 0.4s ease' },
  deptGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '10px' },
  deptCard: { display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e0e0e0' },
  deptIcon: { fontSize: '20px', flexShrink: 0 },
  deptInfo: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 },
  deptName: { fontSize: '12px', fontWeight: '600', color: '#333' },
  deptComment: { fontSize: '11px', color: '#888', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  approvalDot: { width: '10px', height: '10px', borderRadius: '50%', flexShrink: 0 },
  historyTitle: { fontSize: '13px', fontWeight: '700', color: '#555', marginBottom: '8px' },
  historyItem: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', backgroundColor: '#f8f9fa', borderRadius: '8px', marginBottom: '6px' },
  historyType: { fontSize: '13px', fontWeight: '600', color: '#333' },
  historyYear: { fontSize: '13px', color: '#888' },
  historyDate: { fontSize: '11px', color: '#aaa', marginTop: '2px' },
}
