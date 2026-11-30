import type { SalarySlip } from './types';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const ATTENDANCE_LABELS: Record<string, string> = {
  present: 'Present',
  wfh: 'Work from home',
  approvedLeave: 'Approved leave',
  unapprovedLeave: 'Unapproved leave',
  halfDay: 'Half days',
  holiday: 'Holidays',
  paidLeave: 'Paid leaves',
  leaveTaken: 'Leave taken',
  unpaidLeave: 'Unpaid leave',
  paidDays: 'Paid days',
};

export interface SlipSettings {
  companyName?: string;
  companyAddress?: string;
  footerNote?: string;
}

export interface RelievingLetterData {
  letterNumber: string;
  employeeName?: string;
  employeeDesignation?: string;
  employeeDepartment?: string;
  dateOfJoining?: string;
  dateOfLeaving?: string;
  issueDate?: string;
  companyName?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
}

const esc = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string
  );

const money = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : '—';

const humanize = (key: string) =>
  key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function documentHtml(title: string, body: string) {
  return `<!doctype html>
<html><head><meta charset="utf-8" />
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #111827; font-size: 12px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #465fff; padding-bottom: 10px; }
  .company { font-size: 18px; font-weight: 700; }
  .muted { color: #6b7280; }
  h1 { font-size: 16px; margin: 0 0 4px; text-align: right; }
  h2 { font-size: 13px; margin: 18px 0 6px; text-transform: uppercase; color: #465fff; letter-spacing: .5px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid #e5e7eb; }
  th { background: #eef1ff; font-size: 11px; text-transform: uppercase; color: #465fff; }
  td.amount { text-align: right; }
  .meta { display: flex; flex-wrap: wrap; gap: 6px 28px; margin-top: 12px; }
  .meta div { width: 45%; }
  .meta span { display: block; color: #6b7280; font-size: 10px; text-transform: uppercase; }
  .net { background: #eef1ff; font-weight: 700; }
  footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #e5e7eb; color: #6b7280; font-size: 10px; }
  .signature { margin-top: 46px; }
</style></head>
<body>
<div class="header">
  <div>
    <div class="company">${esc(title)}</div>
  </div>
</div>
${body}
</body></html>`;
}

export function salarySlipHtml(slip: SalarySlip, settings: SlipSettings | null): string {
  const company = settings?.companyName || 'JPCO';
  const month = MONTHS[(slip.month ?? 1) - 1];
  const attendance = Object.entries(slip.attendanceBreakdown ?? {});
  const salary = Object.entries(slip.salaryBreakup ?? {});

  const body = `
  <div class="header" style="border-bottom:none;padding-bottom:0">
    <div class="company">${esc(company)}</div>
    <div style="text-align:right">
      <h1>SALARY SLIP</h1>
      <div class="muted">${esc(month)} ${esc(slip.year)}</div>
      ${slip.slipNumber ? `<div class="muted">Slip ${esc(slip.slipNumber)}</div>` : ''}
    </div>
  </div>
  ${settings?.companyAddress ? `<div class="muted" style="margin-top:4px">${esc(settings.companyAddress)}</div>` : ''}

  <div class="meta">
    <div><span>Employee</span><b>${esc(slip.name || '—')}</b></div>
    <div><span>Employee code</span>${esc(slip.employeeCode || '—')}</div>
    <div><span>Designation</span>${esc(slip.designation || '—')}</div>
    <div><span>Department</span>${esc(slip.department || '—')}</div>
    <div><span>Paid days</span>${esc(slip.paidDays)} / ${esc(slip.totalDaysInMonth)}</div>
    <div><span>Month</span>${esc(month)} ${esc(slip.year)}</div>
  </div>

  <h2>Attendance</h2>
  <table><tbody>
    ${attendance
      .map(
        ([key, value]) =>
          `<tr><td>${esc(ATTENDANCE_LABELS[key] || humanize(key))}</td><td class="amount">${esc(value)}</td></tr>`
      )
      .join('')}
  </tbody></table>

  <h2>Earnings &amp; deductions</h2>
  <table><tbody>
    ${salary
      .map(
        ([key, value]) =>
          `<tr class="${key === 'netSalary' ? 'net' : ''}"><td>${esc(humanize(key))}</td><td class="amount">${money(value)}</td></tr>`
      )
      .join('')}
  </tbody></table>

  <footer>${esc(settings?.footerNote || 'This is a computer-generated salary slip.')}</footer>`;

  return documentHtml(company, body);
}

export function relievingLetterHtml(letter: RelievingLetterData, settings: SlipSettings | null): string {
  const company = letter.companyName || settings?.companyName || 'JPCO';
  const body = `
  <div class="header">
    <div class="company">${esc(company)}</div>
    <div style="text-align:right">
      <h1>RELIEVING LETTER</h1>
      <div class="muted">${esc(letter.letterNumber)}</div>
      <div class="muted">Issue date: ${esc(letter.issueDate || '—')}</div>
    </div>
  </div>

  <p style="margin-top:18px">To whomsoever it may concern,</p>

  <p>
    This is to certify that <b>${esc(letter.employeeName || '—')}</b>
    ${letter.employeeDesignation ? `, ${esc(letter.employeeDesignation)}` : ''}
    ${letter.employeeDepartment ? ` in the ${esc(letter.employeeDepartment)} department` : ''},
    was employed with ${esc(company)} from <b>${esc(letter.dateOfJoining || '—')}</b>
    to <b>${esc(letter.dateOfLeaving || '—')}</b>.
  </p>
  <p>
    All company dues, assets and responsibilities have been settled. They are relieved of their
    duties with effect from ${esc(letter.dateOfLeaving || '—')} and are free to pursue other opportunities.
  </p>
  <p>We wish them the very best in future endeavours.</p>

  <div class="signature">
    <div><b>${esc(letter.signatoryName || '—')}</b></div>
    <div class="muted">${esc(letter.signatoryDesignation || '')}</div>
    <div class="muted">${esc(company)}</div>
  </div>`;

  return documentHtml(company, body);
}
