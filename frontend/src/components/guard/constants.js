import {
  Home,
  Search,
  Laptop,
  FileCheck2,
  UserPlus,
  ClipboardList,
  BarChart3,
  Bell,
  Settings,
} from 'lucide-react'

export const COLORS = {
  primary: '#0B2A8A',
  success: '#16A34A',
  warning: '#F59E0B',
  danger: '#DC2626',
  background: '#F8FAFC',
  ink: '#0F172A',
  muted: '#64748B',
  line: '#E2E8F0',
}

export const MENU_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', Icon: Home },
  { id: 'scan', label: 'Scan & Verify', Icon: Search },
  { id: 'laptop', label: 'Laptop Verification', Icon: Laptop },
  { id: 'clearance', label: 'Clearance Verification', Icon: FileCheck2 },
  { id: 'guest', label: 'Guest Registration', Icon: UserPlus },
  { id: 'incidents', label: 'Incident Reports', Icon: ClipboardList },
  { id: 'logs', label: 'Activity Logs', Icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', Icon: Bell },
  { id: 'settings', label: 'Settings', Icon: Settings },
]

export const DEPARTMENTS = [
  { code: 'LIBRARY', name: 'Library', emoji: '📚' },
  { code: 'REGISTRAR', name: 'Registrar', emoji: '🏢' },
  { code: 'FINANCE', name: 'Finance', emoji: '💰' },
  { code: 'ICT', name: 'ICT', emoji: '🖥' },
  { code: 'DORMITORY', name: 'Dormitory', emoji: '🏠' },
]

export const GUEST_FIELDS = [
  { key: 'guestName', label: 'Full Name', placeholder: 'e.g. John Doe' },
  { key: 'phone', label: 'Phone Number', placeholder: 'e.g. +251911234567' },
  { key: 'purpose', label: 'Purpose of Visit', placeholder: 'e.g. Meeting with faculty' },
  { key: 'deviceBrand', label: 'Device Brand', placeholder: 'e.g. Dell' },
  { key: 'deviceModel', label: 'Device Model', placeholder: 'e.g. Latitude 5520' },
  { key: 'serialNumber', label: 'Device Serial Number', placeholder: 'e.g. SN-DELL-001' },
]

export const SEARCH_TYPES = [
  { id: 'code', label: 'QR Code' },
  { id: 'studentId', label: 'Student ID' },
  { id: 'serialNumber', label: 'Serial Number' },
  { id: 'guestName', label: 'Guest Name' },
]
