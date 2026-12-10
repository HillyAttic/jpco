/**
 * GenerateSlipsPanel
 * Panel for selecting employees, month/year, previewing and generating salary slips
 */

'use client';

import { useState, useEffect, useRef } from 'react';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';
import { EmployeeSalary, PayrollSettings, SalaryCalculationResult, SalarySlipTemplate } from '@/types/payroll.types';
import { payrollService } from '@/services/payroll.service';
import { authenticatedFetch } from '@/lib/api-client';
import { SalarySlipPreview } from '@/components/payroll/SalarySlipPreview';
import { EditSalarySlipModal } from '@/components/payroll/EditSalarySlipModal';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertTriangle, Download } from 'lucide-react';
import { generateSalarySlipPDF } from '@/components/payroll/SalarySlipPDF';
import dynamic from 'next/dynamic';

// Lazy load the attendance calendar modal
const AttendanceCalendarModal = dynamic(() => import('@/components/attendance/AttendanceCalendarModal').then(mod => ({ default: mod.AttendanceCalendarModal })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div></div>,
  ssr: false,
});

interface Employee {
  id: string;
  employeeId: string;
  name: string;
  department?: string;
  designation?: string;
  doj?: string | null;
  pan?: string | null;
  grossSalary?: number;
}

interface GenerateSlipsPanelProps {
  settings: PayrollSettings | null;
  onGenerationComplete?: () => void;
  onNavigateToSettings?: () => void;
}

interface EmployeeWithCalculation extends Employee {
  selected: boolean;
  calculation?: SalaryCalculationResult | null;
  loading?: boolean;
  slipId?: string; // ID of existing saved slip for this employee/month/year
}

interface CalculationProgress {
  current: number;
  total: number;
  successCount: number;
  errorCount: number;
}

export function GenerateSlipsPanel({ settings, onGenerationComplete, onNavigateToSettings }: GenerateSlipsPanelProps) {
  const [employees, setEmployees] = useState<EmployeeWithCalculation[]>([]);
  const [month, setMonth] = useState(new Date().getMonth());
  const [year, setYear] = useState(new Date().getFullYear());
  const [calculating, setCalculating] = useState(false);
  const [calculationProgress, setCalculationProgress] = useState<CalculationProgress | null>(null);
  const [generating, setGenerating] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [cleaningSlipId, setCleaningSlipId] = useState<string | null>(null);
  const [previewSlip, setPreviewSlip] = useState<EmployeeSalary | null>(null);
  const [downloadingSlipId, setDownloadingSlipId] = useState<string | null>(null);
  const [editSlip, setEditSlip] = useState<EmployeeSalary | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [templates, setTemplates] = useState<SalarySlipTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');

  // Local access config state (avoids stale prop issue)
  const [localAccessConfig, setLocalAccessConfig] = useState<Record<string, Record<string, boolean>>>({});

  // Attendance calendar modal state
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [selectedEmployeeForAttendance, setSelectedEmployeeForAttendance] = useState<{ id: string; name: string } | null>(null);

  // Ref to track which year-month's access config has been applied (prevents re-applying on re-renders)
  const appliedConfigKey = useRef<string | null>(null);

  // Sync local access config with settings prop when it changes
  useEffect(() => {
    if (settings?.accessConfig) {
      setLocalAccessConfig(settings.accessConfig);
    }
  }, [settings?.accessConfig]);

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  useEffect(() => {
    fetchEmployees();
    fetchTemplates();
    fetchExistingSlips();
  }, []);

  // Reset the ref when period changes so config gets reapplied
  useEffect(() => {
    appliedConfigKey.current = null;
  }, [month, year]);

  // Re-fetch existing slips when period changes
  useEffect(() => {
    fetchExistingSlips();
  }, [month, year]);

  // Apply saved access config when period changes (race-condition-safe)
  useEffect(() => {
    const key = `${year}-${month}`;

    // Guard: need employees and haven't applied this period yet
    if (employees.length === 0) return;
    if (appliedConfigKey.current === key) return;

    const savedConfig = localAccessConfig[key] || {};
    setEmployees(prev =>
      prev.map(emp => ({
        ...emp,
        selected: savedConfig[emp.id] ?? false,
      }))
    );

    appliedConfigKey.current = key;
  }, [localAccessConfig, month, year]);

  const fetchTemplates = async () => {
    try {
      const list = await payrollService.getTemplates();
      setTemplates(list);
      // Default to the first template if available
      if (list.length > 0) {
        setSelectedTemplateId(list[0].id ?? '');
      }
    } catch (error) {
      console.error('Failed to fetch templates:', error);
    }
  };

  const fetchEmployees = async () => {
    try {
      const response = await authenticatedFetch('/api/employees?status=active');
      if (response.ok) {
        const json = await response.json();
        const list: Employee[] = Array.isArray(json) ? json : json.data ?? [];

        // Apply saved access config immediately when loading employees
        const key = `${year}-${month}`;
        const savedConfig = localAccessConfig[key];

        setEmployees(
          list
            .map(emp => ({
              ...emp,
              selected: savedConfig ? (savedConfig[emp.id] ?? false) : false,
            }))
            .sort((a, b) => a.name.localeCompare(b.name))
        );

        // Only mark as applied if we actually had config data to apply
        if (savedConfig) {
          appliedConfigKey.current = key;
        }
      }
    } catch (error) {
      toast.error('Failed to fetch employees');
      console.error(error);
    }
  };

  /**
   * Fetch existing slips for the current period and attach slipId to each employee
   */
  const fetchExistingSlips = async () => {
    try {
      const savedSlips = await payrollService.getSlips({ month, year, includeAll: true });
      const slipMap = new Map(savedSlips.map(s => [s.employeeId, s.id]));

      setEmployees(prev =>
        prev.map(emp => ({
          ...emp,
          slipId: slipMap.get(emp.id) || undefined,
        }))
      );
    } catch (error) {
      console.error('Failed to fetch existing slips:', error);
    }
  };

  const handleCalculateAll = async () => {
    if (!settings) {
      toast.error('Please configure payroll settings first. Go to the Payroll Settings tab.');
      return;
    }

    setCalculating(true);
    const updatedEmployees = [...employees];
    setCalculationProgress({ current: 0, total: updatedEmployees.length, successCount: 0, errorCount: 0 });
    let successCount = 0;
    let errorCount = 0;
    try {
      for (let i = 0; i < updatedEmployees.length; i++) {
        updatedEmployees[i] = { ...updatedEmployees[i], loading: true };
        setEmployees([...updatedEmployees]);

        try {
          const result = await payrollService.calculateSalary(
            updatedEmployees[i].id,
            month,
            year
          );
          updatedEmployees[i] = {
            ...updatedEmployees[i],
            calculation: result,
            loading: false,
          };
          successCount++;
          setCalculationProgress({ current: i + 1, total: updatedEmployees.length, successCount, errorCount });
        } catch (error) {
          updatedEmployees[i] = {
            ...updatedEmployees[i],
            calculation: null,
            loading: false,
          };
          errorCount++;
          setCalculationProgress({ current: i + 1, total: updatedEmployees.length, successCount, errorCount });
          console.error(`Failed to calculate for ${updatedEmployees[i].name}:`, error);
        }
      }

      // Merge saved Firestore data into calculations so manual edits survive refresh
      try {
        const savedSlips = await payrollService.getSlips({ month, year, includeAll: true });
        for (let i = 0; i < updatedEmployees.length; i++) {
          const saved = savedSlips.find(s => s.employeeId === updatedEmployees[i].id);
          const existingCalc = updatedEmployees[i].calculation;
          if (!saved || !existingCalc) continue;
          updatedEmployees[i] = {
            ...updatedEmployees[i],
            grossSalary: saved.grossSalary || updatedEmployees[i].grossSalary || 0,
            designation: saved.designation || updatedEmployees[i].designation,
            department: saved.department || updatedEmployees[i].department,
            calculation: {
              ...existingCalc,
              paidDays: saved.paidDays ?? existingCalc.paidDays,
              attendanceBreakdown: saved.attendanceBreakdown,
              salaryBreakup: saved.salaryBreakup,
              totalDaysInMonth: existingCalc.totalDaysInMonth,
            },
          };
        }
      } catch (e) {
        console.error('[GenerateSlipsPanel] Failed to merge saved slips:', e);
      }

      setEmployees(updatedEmployees);

      if (successCount > 0 && errorCount === 0) {
        toast.success(`Calculated salaries for ${successCount} employee(s)`);
      } else if (successCount > 0) {
        toast.warn(`Calculated ${successCount} of ${updatedEmployees.length}. ${errorCount} failed — check employee salary config.`);
      } else {
        toast.error(`Failed to calculate any salaries. Ensure employees have gross salary configured.`);
      }
    } catch (error) {
      toast.error('Failed to calculate salaries');
      console.error(error);
    } finally {
      setCalculating(false);
      setCalculationProgress(null);
    }
  };

  /**
   * Calculate salary for a single employee (individual calculation)
   * Merges any saved Firestore slip data so manual edits survive refresh.
   */
  const handleCalculateEmployee = async (employee: EmployeeWithCalculation) => {
    if (!settings) {
      toast.error('Please configure payroll settings first. Go to the Payroll Settings tab.');
      return;
    }
    if (employee.loading) return; // avoid double-clicks

    // Optimistic loading state for this row only
    setEmployees(prev =>
      prev.map(e => (e.id === employee.id ? { ...e, loading: true } : e))
    );

    try {
      const result = await payrollService.calculateSalary(employee.id, month, year);

      if (!result) {
        setEmployees(prev =>
          prev.map(e => (e.id === employee.id ? { ...e, calculation: null, loading: false } : e))
        );
        toast.error(`Failed to calculate salary for ${employee.name}. Check employee salary config.`);
        return;
      }

      // Merge saved Firestore data into the calculation so manual edits survive refresh
      let calculation: SalaryCalculationResult = result;
      let grossSalary = employee.grossSalary;
      let designation = employee.designation;
      let department = employee.department;
      try {
        const savedSlips = await payrollService.getSlips({ employeeId: employee.id, month, year, includeAll: true });
        const saved = savedSlips.find(s => s.employeeId === employee.id);
        if (saved) {
          grossSalary = saved.grossSalary || grossSalary || 0;
          designation = saved.designation || designation;
          department = saved.department || department;
          calculation = {
            ...result,
            paidDays: saved.paidDays ?? result.paidDays,
            attendanceBreakdown: saved.attendanceBreakdown,
            salaryBreakup: saved.salaryBreakup,
            totalDaysInMonth: result.totalDaysInMonth,
          };
        }
      } catch (e) {
        console.error('[GenerateSlipsPanel] Failed to merge saved slip:', e);
      }

      setEmployees(prev =>
        prev.map(e =>
          e.id === employee.id
            ? { ...e, calculation, loading: false, grossSalary, designation, department }
            : e
        )
      );

      toast.success(`Calculated salary for ${employee.name}`);
    } catch (error) {
      console.error(`Failed to calculate for ${employee.name}:`, error);
      setEmployees(prev =>
        prev.map(e => (e.id === employee.id ? { ...e, loading: false } : e))
      );
      toast.error(`Failed to calculate salary for ${employee.name}`);
    }
  };

  const handleToggleAccess = async (id: string) => {
    // Get the new selected state before toggling
    const emp = employees.find(e => e.id === id);
    const newState = !emp?.selected;

    // Optimistic local update
    setEmployees(prev =>
      prev.map(e => (e.id === id ? { ...e, selected: newState } : e))
    );

    // Then persist to Firestore
    try {
      const key = `${year}-${month}`;
      // Build from local state (not stale settings prop)
      const currentConfig = localAccessConfig;
      const monthConfig = currentConfig[key] || {};
      const newAccessConfig = {
        ...currentConfig,
        [key]: {
          ...monthConfig,
          [id]: newState,
        },
      };

      // Update local state immediately so subsequent toggles use fresh data
      setLocalAccessConfig(newAccessConfig);

      // 1. Persist to settings
      await payrollService.saveAccessConfig(newAccessConfig);

      // 2. Update accessGranted on existing slip if one exists
      console.log(`[GenerateSlipsPanel] handleToggleAccess - Looking for slip: employeeId=${id}, month=${month}, year=${year}`);

      // Try to find the slip with includeAll=true (bypasses accessGranted filter)
      const existingSlips = await payrollService.getSlips({ employeeId: id, month, year, includeAll: true });
      console.log(`[GenerateSlipsPanel] handleToggleAccess - Found ${existingSlips.length} slip(s)`, existingSlips);

      if (existingSlips.length > 0 && existingSlips[0].id) {
        const slipId = existingSlips[0].id;
        console.log(`[GenerateSlipsPanel] handleToggleAccess - Updating slip ${slipId} to accessGranted=${newState}`);

        const success = await payrollService.updateSlipAccess(slipId, newState);
        console.log(`[GenerateSlipsPanel] handleToggleAccess - Update result: ${success}`);

        if (!success) {
          console.error(`[GenerateSlipsPanel] handleToggleAccess - Failed to update slip access`);
          toast.error('Failed to update slip access');
        } else {
          toast.success(`Access ${newState ? 'granted' : 'revoked'} for ${emp?.name || 'employee'}`);
        }
      } else {
        console.warn(`[GenerateSlipsPanel] handleToggleAccess - No slip found for employee ${id}. The slip may not have been generated yet.`);
        toast.warn(`No slip found for this period. Generate the slip first.`);
      }
    } catch (error) {
      console.error('Failed to save access config:', error);
      toast.error('Failed to save access settings');
    }
  };

  const handleToggleAll = async () => {
    const allEnabled = employees.every(emp => emp.selected);
    const newState = !allEnabled;

    // Optimistic local update
    setEmployees(prev =>
      prev.map(emp => ({ ...emp, selected: newState }))
    );

    try {
      const key = `${year}-${month}`;
      const currentConfig = localAccessConfig;
      const monthConfig = currentConfig[key] || {};

      // Build config with all employees set to newState
      const newAccessConfig = {
        ...currentConfig,
        [key]: {
          ...monthConfig,
          ...Object.fromEntries(employees.map(emp => [emp.id, newState])),
        },
      };

      // Update local state immediately so subsequent toggles use fresh data
      setLocalAccessConfig(newAccessConfig);

      // 1. Persist to settings
      await payrollService.saveAccessConfig(newAccessConfig);

      // 2. Update accessGranted on existing slips for this period
      const existingSlips = await payrollService.getSlips({ month, year, includeAll: true });
      if (existingSlips.length > 0) {
        const updates = existingSlips
          .filter(slip => slip.id)
          .map(slip => ({ slipId: slip.id!, accessGranted: newState }));

        if (updates.length > 0) {
          await payrollService.batchUpdateSlipAccess(updates);
        }
      }
    } catch (error) {
      console.error('Failed to update all toggles:', error);
      toast.error('Failed to update all toggles');
    }
  };

  // Build the same issued slip for both Preview and Download.
  const buildSlipFromEmployee = async (employee: EmployeeWithCalculation): Promise<EmployeeSalary | null> => {
    if (!employee.calculation || !settings) return null;

    // Build slip from live calculation (always use fresh attendance data)
    const slip: EmployeeSalary = {
      employeeId: employee.id,
      name: employee.name,
      employeeCode: employee.employeeId,
      designation: employee.designation || '',
      department: employee.department || '',
      doj: employee.doj ?? null,
      pan: employee.pan ?? null,
      grossSalary: employee.grossSalary || 0,
      month,
      year,
      totalDaysInMonth: employee.calculation.totalDaysInMonth,
      paidDays: employee.calculation.paidDays,
      attendanceBreakdown: employee.calculation.attendanceBreakdown,
      salaryBreakup: employee.calculation.salaryBreakup,
      slipNumber: `SAL-${year}${String(month + 1).padStart(2, '0')}-${employee.employeeId}`,
      generatedBy: '',
      accessGranted: true,
    };

    // If a saved slip exists, merge manual edits (salary breakup, deductions, employee info)
    // but always keep the live attendance breakdown to avoid stale data
    try {
      const existingSlips = await payrollService.getSlips({
        employeeId: employee.id,
        month,
        year,
      });
      if (existingSlips.length > 0) {
        const saved = existingSlips[0];
        // Merge saved manual edits but preserve live attendance data
        slip.salaryBreakup = saved.salaryBreakup;
        // Prefer the live employee record for DOJ/PAN (the slip snapshot may predate
        // the values being configured on the salary-config page), falling back to the
        // slip's stored value when the employee record has none.
        slip.doj = employee.doj || saved.doj;
        slip.pan = employee.pan || saved.pan;
        // Saved slip's attendanceBreakdown is authoritative — it may carry manual
        // admin edits (e.g. Unpaid Leave). Do not overwrite it with the live calculation.
        slip.attendanceBreakdown = saved.attendanceBreakdown ?? employee.calculation.attendanceBreakdown;
      }
    } catch (error) {
      console.error('Failed to check for existing slip:', error);
    }

    return slip;
  };

  const handlePreview = async (employee: EmployeeWithCalculation) => {
    const slip = await buildSlipFromEmployee(employee);
    if (slip) setPreviewSlip(slip);
  };

  const downloadSlip = async (slip: EmployeeSalary) => {
    if (!settings || downloadingSlipId) return;
    setDownloadingSlipId(slip.employeeId);
    try {
      await generateSalarySlipPDF(slip, settings, templates.find(t => t.id === selectedTemplateId) ?? null);
      toast.success(`Salary slip downloaded for ${slip.name}`);
    } catch (error) {
      console.error('Failed to generate salary slip PDF:', error);
      toast.error(`Failed to generate salary slip for ${slip.name}`);
    } finally {
      setDownloadingSlipId(null);
    }
  };

  const handleDownload = async (employee: EmployeeWithCalculation) => {
    if (!employee.calculation) {
      toast.error(`Calculate salary for ${employee.name} before downloading.`);
      return;
    }
    const slip = await buildSlipFromEmployee(employee);
    if (slip) await downloadSlip(slip);
  };

  const handleEdit = async (employee: EmployeeWithCalculation) => {
    if (!settings) {
      toast.error('Please configure payroll settings first');
      return;
    }

    // Try to find an existing saved slip for this employee/month/year
    try {
      const existingSlips = await payrollService.getSlips({
        employeeId: employee.id,
        month,
        year,
      });

      if (existingSlips.length > 0) {
        // Use the existing saved slip, but prefer the live employee record for
        // DOJ/PAN — the snapshot may predate those being configured.
        const saved = existingSlips[0];
        setEditSlip({
          ...saved,
          doj: employee.doj || saved.doj,
          pan: employee.pan || saved.pan,
        });
        return;
      }
    } catch (error) {
      console.error('Failed to check for existing slip:', error);
    }

    // If no saved slip, build a synthetic one from the calculation (if available)
    if (employee.calculation) {
      const slip: EmployeeSalary = {
        employeeId: employee.id,
        name: employee.name,
        employeeCode: employee.employeeId,
        designation: employee.designation || '',
        department: employee.department || '',
        doj: employee.doj ?? null,
        pan: employee.pan ?? null,
        grossSalary: employee.grossSalary || 0,
        month,
        year,
        totalDaysInMonth: employee.calculation.totalDaysInMonth,
        paidDays: employee.calculation.paidDays,
        attendanceBreakdown: employee.calculation.attendanceBreakdown,
        salaryBreakup: employee.calculation.salaryBreakup,
        slipNumber: `SAL-${year}${String(month + 1).padStart(2, '0')}-${employee.employeeId}`,
        generatedBy: '',
        accessGranted: true,
      };
      setEditSlip(slip);
    } else {
      toast.error('Please calculate salary first before editing');
    }
  };

  const handleSaveEdit = async (data: {
    grossSalary: number;
    designation?: string;
    department?: string;
    pan?: string | null;
    doj?: string | null;
    present: number;
    wfh: number;
    halfDay: number;
    paidLeave: number;
    leaveTaken: number;
    unpaidLeave: number;
    holiday: number;
    paidDays: number;
    basic: number;
    hra: number;
    special: number;
    epf: number;
    esi: number;
    professionalTax: number;
    tds: number;
    loanRecovery: number;
    otherDeduction: number;
    leaveDeduction: number;
  }) => {
    if (!editSlip) return;

    setEditLoading(true);
    try {
      const totalDeductions =
        data.epf + data.esi + data.professionalTax +
        data.tds + data.loanRecovery + data.otherDeduction + (data.leaveDeduction || 0);
      const totalEarnings = data.basic + data.hra + data.special;
      const netSalary = totalEarnings - totalDeductions;

      const slipId = editSlip.id;

      if (slipId) {
        // Slip already exists — update it
        const success = await payrollService.updateSlip(slipId, {
          grossSalary: data.grossSalary,
          paidDays: data.paidDays,
          designation: data.designation || '',
          department: data.department || '',
          pan: data.pan || null,
          doj: data.doj || null,
          salaryBreakup: {
            basic: data.basic,
            hra: data.hra,
            special: data.special,
            totalDeductions,
            netSalary,
            epf: data.epf,
            esi: data.esi,
            professionalTax: data.professionalTax,
            tds: data.tds,
            loanRecovery: data.loanRecovery,
            otherDeduction: data.otherDeduction,
            leaveDeduction: data.leaveDeduction ?? 0,
          },
          attendanceBreakdown: {
            present: data.present,
            wfh: data.wfh,
            approvedLeave: data.leaveTaken,
            unapprovedLeave: 0,
            halfDay: data.halfDay,
            holiday: data.holiday,
            paidLeave: data.paidLeave,
            leaveTaken: data.leaveTaken,
            unpaidLeave: data.unpaidLeave,
            paidDays: data.paidDays,
          },
        });
        if (!success) throw new Error('Update failed');

        // Update the employee list to reflect edited values (includes calculation for Preview refresh)
        setEmployees(prev =>
          prev.map(emp => {
            if (emp.id !== editSlip.employeeId) return emp;
            return {
              ...emp,
              grossSalary: data.grossSalary,
              designation: data.designation || emp.designation,
              department: data.department || emp.department,
              calculation: emp.calculation ? {
                ...emp.calculation,
                paidDays: data.paidDays,
                salaryBreakup: {
                  basic: data.basic,
                  hra: data.hra,
                  special: data.special,
                  totalDeductions,
                  netSalary,
                  epf: data.epf,
                  esi: data.esi,
                  professionalTax: data.professionalTax,
                  tds: data.tds,
                  loanRecovery: data.loanRecovery,
                  otherDeduction: data.otherDeduction,
                  leaveDeduction: data.leaveDeduction ?? 0,
                },
                attendanceBreakdown: {
                  present: data.present,
                  wfh: data.wfh,
                  approvedLeave: data.leaveTaken,
                  unapprovedLeave: 0,
                  halfDay: data.halfDay,
                  holiday: data.holiday,
                  paidLeave: data.paidLeave,
                  leaveTaken: data.leaveTaken,
                  unpaidLeave: data.unpaidLeave,
                  paidDays: data.paidDays,
                },
              } : emp.calculation,
            };
          })
        );
      } else {
        // No saved slip yet — generate one for this employee then update it
        const response = await authenticatedFetch('/api/payroll/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employeeIds: [editSlip.employeeId],
            month,
            year,
            accessMap: { [editSlip.employeeId]: true },
          }),
        });

        if (!response.ok) throw new Error('Failed to generate slip');
        const result = await response.json();
        const generatedSlip = result.slips?.[0];
        if (!generatedSlip) throw new Error('No slip returned');

        // Now update it with the edited values
        const success = await payrollService.updateSlip(generatedSlip.id, {
          grossSalary: data.grossSalary,
          paidDays: data.paidDays,
          designation: data.designation || '',
          department: data.department || '',
          pan: data.pan || null,
          doj: data.doj || null,
          salaryBreakup: {
            basic: data.basic,
            hra: data.hra,
            special: data.special,
            totalDeductions,
            netSalary,
            leaveDeduction: data.leaveDeduction ?? 0,
          },
          attendanceBreakdown: {
            present: data.present,
            wfh: data.wfh,
            approvedLeave: data.leaveTaken,
            unapprovedLeave: 0,
            halfDay: data.halfDay,
            holiday: data.holiday,
            paidLeave: data.paidLeave,
            leaveTaken: data.leaveTaken,
            unpaidLeave: data.unpaidLeave,
            paidDays: data.paidDays,
          },
        });
        if (!success) throw new Error('Update failed');

        setEmployees(prev =>
          prev.map(emp => {
            if (emp.id !== editSlip.employeeId) return emp;
            return {
              ...emp,
              grossSalary: data.grossSalary,
              designation: data.designation || emp.designation,
              department: data.department || emp.department,
              calculation: emp.calculation ? {
                ...emp.calculation,
                paidDays: data.paidDays,
                salaryBreakup: {
                  basic: data.basic,
                  hra: data.hra,
                  special: data.special,
                  totalDeductions,
                  netSalary,
                  leaveDeduction: data.leaveDeduction ?? 0,
                },
                attendanceBreakdown: {
                  present: data.present,
                  wfh: data.wfh,
                  approvedLeave: data.leaveTaken,
                  unapprovedLeave: 0,
                  halfDay: data.halfDay,
                  holiday: data.holiday,
                  paidLeave: data.paidLeave,
                  leaveTaken: data.leaveTaken,
                  unpaidLeave: data.unpaidLeave,
                  paidDays: data.paidDays,
                },
              } : emp.calculation,
            };
          })
        );
      }
    } catch (error) {
      throw error;
    } finally {
      setEditLoading(false);
    }
  };

  const handleGenerate = async () => {
    const selectedEmployees = employees.filter(emp => emp.selected && emp.calculation);
    const selectedWithoutCalculation = employees.filter(emp => emp.selected && !emp.calculation);

    if (selectedEmployees.length === 0) {
      toast.error('Please enable access for at least one employee with calculations');
      return;
    }

    // Warn if some selected employees don't have calculations
    if (selectedWithoutCalculation.length > 0) {
      const names = selectedWithoutCalculation.map(emp => emp.name).join(', ');
      toast.warn(`${selectedWithoutCalculation.length} employee(s) enabled but missing calculations: ${names}. Their slips will NOT be generated.`);
    }

    // Filter out employees who already have a saved slip for this period
    const employeesWithoutSlips = selectedEmployees.filter(emp => !emp.slipId);
    const employeesWithExistingSlips = selectedEmployees.filter(emp => emp.slipId);

    if (employeesWithoutSlips.length === 0 && employeesWithExistingSlips.length > 0) {
      toast.success(`All ${employeesWithExistingSlips.length} selected employee(s) already have salary slips for this period. Nothing to regenerate.`);
      return;
    }

    if (employeesWithoutSlips.length === 0) {
      toast.error('Please enable access for at least one employee without an existing slip');
      return;
    }

    if (employeesWithExistingSlips.length > 0) {
      if (!confirm(`Generate slips for ${employeesWithoutSlips.length} employee(s)? ${employeesWithExistingSlips.length} employee(s) already have slips and will be skipped.`)) {
        return;
      }
    } else {
      if (!confirm(`Generate salary slips for ${employeesWithoutSlips.length} employee(s)?`)) {
        return;
      }
    }

    setGenerating(true);
    try {
      const employeeIds = employeesWithoutSlips.map(emp => emp.id);
      const accessMap: Record<string, boolean> = {};
      employees.forEach(emp => {
        accessMap[emp.id] = emp.selected;
      });

      console.log('[GenerateSlipsPanel] Generating slips for employeeIds:', employeeIds, `(filtered out ${employeesWithExistingSlips.length} with existing slips)`);
      console.log('[GenerateSlipsPanel] accessMap:', JSON.stringify(accessMap));

      const response = await authenticatedFetch('/api/payroll/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeIds, month, year, accessMap }),
      });

      if (response.ok) {
        const data = await response.json();
        const slips = data.slips;

        if (slips.length === 0 && employeeIds.length > 0) {
          toast.success(`Salary slips for this period already exist and are up to date — no new slips were needed for ${employeeIds.length} employee(s).`);
        } else if (slips.length < employeeIds.length) {
          const skipped = employeeIds.length - slips.length;
          toast.success(`Generated ${slips.length} slip(s). ${skipped} already existed and were skipped.`);
        } else {
          toast.success(`Successfully generated ${slips.length} salary slip(s)`);
        }
        onGenerationComplete?.();
        setEmployees(prev => prev.map(emp => ({ ...emp, selected: false })));
      } else {
        toast.error('Failed to generate salary slips');
      }
    } catch (error) {
      toast.error('Failed to generate salary slips');
      console.error(error);
    } finally {
      setGenerating(false);
    }
  };

  const handleCleanupSlips = async () => {
    const confirmMessage = `⚠️ WARNING: This will DELETE all generated salary slips for ${monthNames[month]} ${year}.\n\nThis action cannot be undone!\n\nAre you sure you want to proceed?`;
    
    if (!confirm(confirmMessage)) {
      return;
    }

    // Double confirmation for safety
    if (!confirm('FINAL CONFIRMATION: Delete all slips for this period?')) {
      return;
    }

    setCleaning(true);
    try {
      console.log(`[GenerateSlipsPanel] Cleaning up slips for month=${month}, year=${year}`);
      
      const response = await authenticatedFetch('/api/payroll/cleanup-slips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, year }),
      });

      if (response.ok) {
        const data = await response.json();
        toast.success(`Successfully deleted ${data.deletedCount} salary slip(s)`);
        onGenerationComplete?.();
        // Reset selections and clear slip IDs
        setEmployees(prev => prev.map(emp => ({ ...emp, selected: false, slipId: undefined })));
      } else {
        const errorData = await response.json();
        toast.error(errorData.error || 'Failed to clean up salary slips');
      }
    } catch (error) {
      toast.error('Failed to clean up salary slips');
      console.error(error);
    } finally {
      setCleaning(false);
    }
  };

  /**
   * Delete a single employee's salary slip for the current period
   */
  const handleDeleteSingleSlip = async (employee: EmployeeWithCalculation) => {
    if (!employee.slipId) return;

    const confirmMessage = `Are you sure you want to delete the salary slip for ${employee.name} (${monthNames[month]} ${year})?\n\nThis action cannot be undone.`;

    if (!confirm(confirmMessage)) {
      return;
    }

    setCleaningSlipId(employee.slipId);
    try {
      const success = await payrollService.deleteSlip(employee.slipId);

      if (success) {
        toast.success(`Deleted salary slip for ${employee.name}`);
        // Remove slipId from this employee
        setEmployees(prev =>
          prev.map(emp =>
            emp.id === employee.id ? { ...emp, slipId: undefined } : emp
          )
        );
        onGenerationComplete?.();
      } else {
        toast.error(`Failed to delete salary slip for ${employee.name}`);
      }
    } catch (error) {
      toast.error(`Failed to delete salary slip for ${employee.name}`);
      console.error(error);
    } finally {
      setCleaningSlipId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Settings not configured warning */}
      {!settings && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
              Payroll settings not configured
            </p>
            <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
              You need to configure payroll settings (company info, salary breakup percentages) before you can calculate or preview salary slips.
            </p>
            {onNavigateToSettings && (
              <Button
                variant="outline"
                size="sm"
                className="mt-3 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/30"
                onClick={onNavigateToSettings}
              >
                Go to Payroll Settings
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Month/Year Selection */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Select Period</h3>
        <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end sm:gap-4">
          <div className="sm:flex-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Month
            </label>
            <select
              value={month}
              onChange={(e) => setMonth(parseInt(e.target.value))}
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
            >
              {monthNames.map((name, idx) => (
                <option key={idx} value={idx}>{name}</option>
              ))}
            </select>
          </div>
          <div className="sm:flex-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Year
            </label>
            <select
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value))}
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
            >
              {[2024, 2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <Button
            onClick={handleCalculateAll}
            loading={calculating}
            disabled={!settings}
            className="col-span-2 w-full sm:w-auto"
          >
            {calculating ? 'Calculating...' : 'Calculate All'}
          </Button>
        </div>
      </div>

      {/* Calculation Progress Bar */}
      {calculating && calculationProgress && (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Calculating salaries...
              </span>
            </div>
            <span className="text-sm text-gray-500 dark:text-gray-400">
              {calculationProgress.current} / {calculationProgress.total}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300 ease-out flex items-center justify-center"
              style={{
                width: `${(calculationProgress.current / calculationProgress.total) * 100}%`,
                background: 'linear-gradient(90deg, #3b82f6, #2563eb)',
              }}
            >
              {calculationProgress.current / calculationProgress.total >= 0.2 && (
                <span className="text-[10px] font-bold text-white leading-none">
                  {Math.round((calculationProgress.current / calculationProgress.total) * 100)}%
                </span>
              )}
            </div>
          </div>

          {/* Stats row */}
          <div className="flex gap-4 mt-2">
            <span className="text-xs text-gray-500">
              ✓ {calculationProgress.successCount} success
            </span>
            {calculationProgress.errorCount > 0 && (
              <span className="text-xs text-red-500">
                ✗ {calculationProgress.errorCount} failed
              </span>
            )}
          </div>
        </div>
      )}

      {/* Employee List */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
              Employees ({employees.length})
            </h3>
            <Button variant="outline" size="sm" onClick={handleToggleAll}>
              {employees.every(emp => emp.selected) ? 'Disable All' : 'Enable All'}
            </Button>
          </div>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 dark:bg-gray-700">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider w-12">
                  #
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Access
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Name
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Employee ID
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Department
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Gross Salary
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Net Salary
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Paid Days
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-600">
              {employees.map((employee, index) => (
                <tr
                  key={employee.id}
                  className={employee.selected ? 'bg-blue-50 dark:bg-blue-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700'}
                >
                  <td className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">
                    {index + 1}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleToggleAccess(employee.id)}
                      className={`w-10 h-6 rounded-full transition-colors relative ${
                        employee.selected
                          ? 'bg-green-500'
                          : 'bg-gray-300 dark:bg-gray-600'
                      }`}
                      title={
                        employee.selected
                          ? `Revoke access for ${employee.name}`
                          : `Grant access to ${employee.name}`
                      }
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                          employee.selected ? 'translate-x-4' : ''
                        }`}
                      />
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => {
                        setSelectedEmployeeForAttendance({ id: employee.id, name: employee.name });
                        setShowAttendanceModal(true);
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer text-left text-sm"
                    >
                      {employee.name}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">
                    {employee.employeeId}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">
                    {employee.department || '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">
                    {employee.grossSalary ? `₹${employee.grossSalary.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-gray-900 dark:text-white">
                    {employee.calculation
                      ? `₹${employee.calculation.salaryBreakup.netSalary.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                      : employee.loading
                      ? 'Calculating...'
                      : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">
                    {employee.calculation ? employee.calculation.paidDays : '-'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-2 justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleCalculateEmployee(employee)}
                        disabled={!settings || employee.loading}
                      >
                        {employee.loading ? 'Calculating...' : 'Calculate'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleEdit(employee)}
                        disabled={employee.loading}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handlePreview(employee)}
                        disabled={!employee.calculation || employee.loading}
                      >
                        Preview
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleDownload(employee)}
                        disabled={!employee.calculation || employee.loading || !!downloadingSlipId}
                      >
                        <Download className="h-4 w-4 mr-1" />
                        {downloadingSlipId === employee.id ? 'Downloading...' : 'Download'}
                      </Button>
                      <Button
                        variant={employee.slipId ? 'destructive' : 'outline'}
                        size="sm"
                        onClick={() => handleDeleteSingleSlip(employee)}
                        disabled={!employee.slipId || cleaningSlipId === employee.slipId}
                        className={employee.slipId
                          ? 'bg-red-600 hover:bg-red-700 text-white dark:bg-red-500 dark:hover:bg-red-600'
                          : 'disabled:opacity-50 disabled:pointer-events-none text-gray-400 border-gray-200 dark:text-gray-600 dark:border-gray-700'
                        }
                      >
                        {cleaningSlipId === employee.slipId ? 'Deleting...' : 'Clean Up'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile card list — the 9-column table is unusable on phones */}
        <div className="md:hidden divide-y divide-gray-200 dark:divide-gray-600">
          {employees.map((employee, index) => (
            <div
              key={employee.id}
              className={`p-4 space-y-3 ${employee.selected ? 'bg-blue-50 dark:bg-blue-900/20' : ''}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <button
                    onClick={() => {
                      setSelectedEmployeeForAttendance({ id: employee.id, name: employee.name });
                      setShowAttendanceModal(true);
                    }}
                    className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline text-left"
                  >
                    {employee.name}
                  </button>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 break-words">
                    {[employee.employeeId, employee.department].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-gray-400">#{index + 1}</span>
                  <button
                    onClick={() => handleToggleAccess(employee.id)}
                    className={`w-10 h-6 rounded-full transition-colors relative ${
                      employee.selected ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'
                    }`}
                    aria-label={employee.selected ? `Revoke access for ${employee.name}` : `Grant access to ${employee.name}`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                        employee.selected ? 'translate-x-4' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="block text-gray-500 dark:text-gray-400">Gross</span>
                  <span className="font-medium text-gray-900 dark:text-white">
                    {employee.grossSalary ? `₹${employee.grossSalary.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '-'}
                  </span>
                </div>
                <div>
                  <span className="block text-gray-500 dark:text-gray-400">Net</span>
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {employee.calculation
                      ? `₹${employee.calculation.salaryBreakup.netSalary.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                      : employee.loading
                      ? 'Calculating...'
                      : '-'}
                  </span>
                </div>
                <div>
                  <span className="block text-gray-500 dark:text-gray-400">Paid days</span>
                  <span className="font-medium text-gray-900 dark:text-white">
                    {employee.calculation ? employee.calculation.paidDays : '-'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => handleCalculateEmployee(employee)}
                  disabled={!settings || employee.loading}
                >
                  {employee.loading ? 'Calculating...' : 'Calculate'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => handleEdit(employee)}
                  disabled={employee.loading}
                >
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => handlePreview(employee)}
                  disabled={!employee.calculation || employee.loading}
                >
                  Preview
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={() => handleDownload(employee)}
                  disabled={!employee.calculation || employee.loading || !!downloadingSlipId}
                >
                  <Download className="h-4 w-4 mr-1" />
                  {downloadingSlipId === employee.id ? 'Downloading...' : 'Download'}
                </Button>
                {employee.slipId && (
                  <Button
                    variant="destructive"
                    size="sm"
                    className="col-span-2 w-full bg-red-600 hover:bg-red-700 text-white"
                    onClick={() => handleDeleteSingleSlip(employee)}
                    disabled={cleaningSlipId === employee.slipId}
                  >
                    {cleaningSlipId === employee.slipId ? 'Deleting...' : 'Clean Up'}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Generate Button */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <Button
          onClick={handleCleanupSlips}
          loading={cleaning}
          size="lg"
          variant="destructive"
          disabled={generating || calculating}
          className="w-full bg-red-600 hover:bg-red-700 text-white sm:w-auto"
        >
          {cleaning ? 'Cleaning Up...' : 'Clean Up Slips'}
        </Button>

        <Button
          onClick={handleGenerate}
          loading={generating}
          size="lg"
          disabled={!employees.some(emp => emp.selected)}
          className="w-full sm:w-auto"
        >
          {generating ? 'Generating...' : `Generate & Save (${employees.filter(emp => emp.selected).length} slips)`}
        </Button>
      </div>

      {/* Preview Dialog */}
      <Dialog open={!!previewSlip} onOpenChange={() => setPreviewSlip(null)}>
        <DialogContent className="max-w-full sm:max-w-4xl max-h-[90vh] overflow-y-auto mx-2 sm:mx-auto">
          <DialogHeader>
            <DialogTitle className="text-base sm:text-lg">Salary Slip Preview</DialogTitle>
          </DialogHeader>

          {/* Template Selector */}
          {templates.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-1">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
                Slip Template:
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="flex-1 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {previewSlip && settings && (
            <div className="overflow-x-auto">
              <SalarySlipPreview
                slip={previewSlip}
                settings={settings}
                template={templates.find((t) => t.id === selectedTemplateId) ?? null}
              />
              <div className="flex justify-end gap-2 mt-4">
                <Button
                  variant="outline"
                  onClick={() => setPreviewSlip(null)}
                  className="w-full sm:w-auto"
                >
                  Close
                </Button>
                <Button
                  onClick={() => downloadSlip(previewSlip)}
                  loading={downloadingSlipId === previewSlip.employeeId}
                  className="w-full sm:w-auto"
                >
                  <Download className="h-4 w-4 mr-1" />
                  Download PDF
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Attendance Calendar Modal */}
      {selectedEmployeeForAttendance && (
        <AttendanceCalendarModal
          isOpen={showAttendanceModal}
          onClose={() => {
            setShowAttendanceModal(false);
            setSelectedEmployeeForAttendance(null);
          }}
          employeeId={selectedEmployeeForAttendance.id}
          employeeName={selectedEmployeeForAttendance.name}
        />
      )}

      {/* Edit Salary Slip Modal */}
      <EditSalarySlipModal
        isOpen={!!editSlip}
        onClose={() => setEditSlip(null)}
        onSave={handleSaveEdit}
        slip={editSlip}
        isLoading={editLoading}
        template={templates.find((t) => t.id === selectedTemplateId) ?? null}
      />
    </div>
  );
}
