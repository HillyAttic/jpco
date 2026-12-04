export type Role = 'admin' | 'manager' | 'employee';

export interface Profile {
  uid: string;
  displayName?: string;
  email?: string;
  role?: Role;
  department?: string | null;
  phoneNumber?: string | null;
  pan?: string | null;
  photoURL?: string | null;
  employeeId?: string;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: 'pending' | 'in-progress' | 'completed' | 'todo' | string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate: string;
  assignedTo?: string[];
  createdBy?: string;
  commentCount?: number;
}

export interface TaskComment {
  id: string;
  author: string;
  content: string;
  createdAt: string;
}

export interface AttendanceStatus {
  isClockedIn: boolean;
  clockInTime?: string;
  isOnBreak: boolean;
  breakStartTime?: string;
  elapsedTime: number; // seconds
  breakDuration: number; // ms
  currentRecordId?: string;
  formSubmissionRequired?: boolean;
  formSubmitted?: boolean;
  unsubmittedForms?: string[];
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  clockIn: string;
  clockOut?: string | null;
  breaks?: { startTime: string; endTime?: string | null }[];
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message?: string;
  body?: string;
  type?: string;
  read?: boolean;
  createdAt?: string;
  actionUrl?: string;
  data?: { url?: string; taskId?: string; [key: string]: unknown };
}

export interface LeaveRequest {
  id: string;
  leaveTypeId?: string;
  leaveType?: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  halfDay?: boolean;
  createdAt?: string;
}

export interface LeaveType {
  id: string;
  name: string;
  code?: string;
  isPaid?: boolean;
}

export interface Client {
  id: string;
  clientName: string;
  businessName?: string;
  serialNumber?: string;
  contact?: { email?: string; phone?: string };
  address?: { line1?: string; city?: string; state?: string; zipCode?: string };
  status?: string;
}

export interface Credential {
  id: string;
  category: 'gst' | 'income-tax' | 'mca';
  clientName: string;
  username: string;
  serialNumber?: string;
  gstNumber?: string;
  panNumber?: string;
  dateOfBirth?: string;
  membershipDin?: string;
}

export interface Employee {
  id?: string;
  employeeId: string;
  name: string;
  email: string;
  role: string;
  status: string;
  department?: string;
  designation?: string;
  phone?: string;
}

export interface SalarySlip {
  id: string;
  employeeId: string;
  name?: string;
  employeeCode?: string;
  designation?: string;
  department?: string;
  month: number;
  year: number;
  slipNumber?: string;
  paidDays: number;
  totalDaysInMonth: number;
  attendanceBreakdown?: Record<string, number>;
  salaryBreakup?: Record<string, number>;
  generatedAt?: string;
}
