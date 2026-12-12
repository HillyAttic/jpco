import {
  parseInvoiceVoice,
  parseMeetingVoice,
} from '@/lib/voice-invoice-meeting-parser';

const now = new Date(2026, 11, 11); // 11 Dec 2026, local time

describe('parseInvoiceVoice', () => {
  it('extracts client, services, amount words and remark', () => {
    const result = parseInvoiceVoice(
      'Create an invoice for Acme Traders for GST filing, amount five thousand rupees, remark urgent'
    );

    expect(result.clientName).toBe('Acme Traders');
    expect(result.services).toBe('GST filing');
    expect(result.amount).toBe('5000');
    expect(result.remark).toBe('urgent');
  });

  it('reads digit amounts with commas', () => {
    const result = parseInvoiceVoice('New invoice for Beta Ltd, amount 12,500');

    expect(result.clientName).toBe('Beta Ltd');
    expect(result.amount).toBe('12500');
  });
});

describe('parseMeetingVoice', () => {
  it('extracts title, date and time range', () => {
    const result = parseMeetingVoice(
      'Schedule a meeting with audit team tomorrow from 10 am to 11 am',
      now
    );

    expect(result.title).toBe('Meeting with audit team');
    expect(result.date).toBe('2026-12-12');
    expect(result.startTime).toBe('10:00');
    expect(result.endTime).toBe('11:00');
  });

  it('uses a one hour slot for a single time', () => {
    const result = parseMeetingVoice('Meeting with Acme at 3 pm', now);

    expect(result.title).toBe('Meeting with Acme');
    expect(result.date).toBe('2026-12-11');
    expect(result.startTime).toBe('15:00');
    expect(result.endTime).toBe('16:00');
  });
});
