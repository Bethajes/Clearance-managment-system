import { BarChart3, Building2, FileText, Laptop, Users } from 'lucide-react'

export const featureCards = [
  {
    icon: Laptop,
    title: 'Laptop Gate Pass System',
    points: [
      'Register personal laptops',
      'Generate QR gate passes',
      'View registration history',
      'Secure campus entry and exit',
    ],
  },
  {
    icon: FileText,
    title: 'Clearance Management System',
    points: [
      'Apply for clearance online',
      'Track approval progress',
      'Receive digital department approvals',
      'Download final clearance certificate',
    ],
  },
]

export const stats = [
  { icon: Users, label: 'Registered Students', value: 12480, suffix: '+' },
  { icon: Laptop, label: 'Registered Laptops', value: 8420, suffix: '+' },
  { icon: BarChart3, label: 'Clearance Requests', value: 3160, suffix: '+' },
  { icon: Building2, label: 'Connected Departments', value: 18, suffix: '' },
]

export const serviceCards = [
  { icon: Laptop, label: 'Laptop Gate Pass', href: '#laptop-gate-pass' },
  { icon: FileText, label: 'Clearance Management', href: '#clearance-management' },
]
