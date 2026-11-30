import assert from 'node:assert/strict';

import { relievingLetterHtml, salarySlipHtml } from '../src/lib/document-html';

const slip = {
  id: 's1',
  employeeId: 'u1',
  name: 'Asha <Rao>',
  employeeCode: 'JP-01',
  month: 3,
  year: 2026,
  paidDays: 26,
  totalDaysInMonth: 31,
  attendanceBreakdown: { present: 26, paidDays: 26 },
  salaryBreakup: { basic: 20000, netSalary: 18500 },
};

const html = salarySlipHtml(slip, { companyName: 'JP & CO', footerNote: 'Confidential' });
assert.match(html, /Asha &lt;Rao&gt;/, 'values are escaped');
assert.match(html, /₹18,500/, 'net salary is formatted as INR');
assert.match(html, /March 2026/, 'month and year render');
assert.match(html, /JP &amp; CO/, 'company name is escaped');

const letter = relievingLetterHtml(
  {
    letterNumber: 'RL-2026-001',
    employeeName: 'Asha Rao',
    dateOfJoining: '2024-04-01',
    dateOfLeaving: '2026-03-31',
    issueDate: '2026-04-01',
  },
  null
);
assert.match(letter, /RL-2026-001/);
assert.match(letter, /2026-03-31/);

console.log('document html checks passed');
