/**
 * Local parsing for spoken invoices and meetings.
 * These only prefill the normal forms — the user reviews every field.
 */

import { parseSpokenDate, toLocalISODate } from '@/lib/voice-task-parser';

/* ---------------------------------- Invoice --------------------------------- */

export interface ParsedInvoiceVoice {
  clientName: string;
  services: string;
  amount: string;
  description: string;
  remark: string;
}

const SMALL_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALE_NUMBERS: Record<string, number> = {
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  lakhs: 100000,
  million: 1000000,
  crore: 10000000,
  crores: 10000000,
};

function parseNumberWords(words: string[]): number | null {
  let total = 0;
  let current = 0;
  let seen = false;

  for (const word of words) {
    if (word in SMALL_NUMBERS) {
      current += SMALL_NUMBERS[word];
      seen = true;
    } else if (word === 'and') {
      continue;
    } else if (word in SCALE_NUMBERS) {
      const scale = SCALE_NUMBERS[word];
      if (scale === 100) current = (current || 1) * scale;
      else {
        total += (current || 1) * scale;
        current = 0;
      }
      seen = true;
    } else if (seen) {
      break;
    }
  }

  const value = total + current;
  return seen && value > 0 ? value : null;
}

export function parseSpokenAmount(text: string): string {
  const digits = text.match(
    /(?:\b(?:rs\.?|rupees?|amount(?:\s+of)?)|₹)\s*(\d[\d,]*(?:\.\d+)?)/i
  );
  if (digits) return digits[1].replace(/,/g, '');

  const bareDigits = text.match(/(?<![\d/.-])(\d{3,}(?:,\d{2,3})*(?:\.\d+)?)(?![\d/.-])/);
  if (bareDigits) return bareDigits[1].replace(/,/g, '');

  const tokens = text.toLowerCase().match(/[a-z]+/g) || [];
  // Try each contiguous number-word run; keep the first valid amount.
  for (let start = 0; start < tokens.length; start += 1) {
    if (!(tokens[start] in SMALL_NUMBERS) && !(tokens[start] in SCALE_NUMBERS)) continue;
    const run: string[] = [];
    for (let i = start; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token in SMALL_NUMBERS || token in SCALE_NUMBERS || token === 'and') run.push(token);
      else break;
    }
    const value = parseNumberWords(run);
    if (value) return String(value);
  }

  return '';
}

function cleanTail(value: string): string {
  return value
    .replace(/\s+(?:amount|total|rs\.?|rupees?|services?|towards|remark|note)\b.*$/i, '')
    .replace(/[\s,;:.-]+$/g, '')
    .trim();
}

export function parseInvoiceVoice(transcript: string): ParsedInvoiceVoice {
  const spoken = transcript.replace(/\s+/g, ' ').trim();
  const working = spoken.replace(
    /^(?:please\s+)?(?:create|make|add|generate|new|raise)\s+(?:an?\s+)?invoice\s*/i,
    ''
  );

  const amount = parseSpokenAmount(working);
  const remark =
    working.match(/\b(?:remark|note)\s*[:\-]?\s*([^,]+)/i)?.[1]?.trim() || '';

  const forParts = working
    .split(/\bfor\b/i)
    .slice(1)
    .map((part) => cleanTail(part))
    .filter(Boolean);

  let clientName = forParts[0] || '';
  let services = forParts[1] || '';

  if (!services) {
    services =
      working.match(/\b(?:services?|towards)\s+([^,]+)/i)?.[1]?.trim() || '';
    services = cleanTail(services);
  }

  if (!clientName) {
    // Fall back to the whole phrase minus the amount/remark clauses.
    clientName = cleanTail(
      working.replace(/\b(?:remark|note)\s*[:\-]?\s*[^,]+/i, '').replace(/[,]/g, ' ')
    );
  }

  return {
    clientName,
    services,
    amount,
    description: spoken,
    remark,
  };
}

/* ---------------------------------- Meeting --------------------------------- */

export interface ParsedMeetingVoice {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  notes: string;
}

function pad(number: number): string {
  return String(number).padStart(2, '0');
}

function to24Hour(hour: number, minute: number, meridiem?: string): number {
  let h = hour % 24;
  const marker = meridiem?.toLowerCase();
  if (marker === 'pm' && h < 12) h += 12;
  if (marker === 'am' && h === 12) h = 0;
  if (!marker) h = h < 8 ? h + 12 : h;
  return h * 60 + Math.min(59, Math.max(0, minute));
}

function formatMinutes(total: number): string {
  const normalized = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(normalized / 60))}:${pad(normalized % 60)}`;
}

function extractTimeRange(text: string): {
  start: number;
  end: number;
  phrase: string;
} | null {
  const range = text.match(
    /(?<!\d)(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|till|until|–|-)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?!\d)/i
  );

  if (range) {
    const firstMarker = range[3];
    const secondMarker = range[6] || firstMarker;
    const firstValue = to24Hour(
      Number(range[1]),
      Number(range[2] || 0),
      firstMarker || secondMarker
    );
    let secondValue = to24Hour(Number(range[4]), Number(range[5] || 0), secondMarker);
    if (secondValue <= firstValue) secondValue += 12 * 60;
    return { start: firstValue, end: secondValue, phrase: range[0] };
  }

  const single = text.match(/(?<!\d)(?:at|from)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (single) {
    const start = to24Hour(Number(single[1]), Number(single[2] || 0), single[3]);
    return { start, end: start + 60, phrase: single[0] };
  }

  return null;
}

export function parseMeetingVoice(
  transcript: string,
  now: Date = new Date()
): ParsedMeetingVoice {
  const spoken = transcript.replace(/\s+/g, ' ').trim();
  const due = parseSpokenDate(spoken, now);
  const time = extractTimeRange(spoken);

  let title = spoken
    .replace(
      /^(?:please\s+)?(?:schedule|create|add|set\s+up|book|arrange|plan)\s+(?:a\s+|an\s+)?(?:client\s+)?(?:meeting|appointment|call|visit)?\s*(?:with\s+)?/i,
      ''
    )
    .trim();

  for (const phrase of [due?.phrase, time?.phrase]) {
    if (phrase) {
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      title = title.replace(new RegExp(escaped, 'ig'), ' ');
    }
  }

  title = title
    .replace(/\s+(?:from|at|on|by)\s*$/i, '')
    .replace(/[\s,;:.-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (/\bmeeting\b/i.test(spoken) && title && !/^meeting\b/i.test(title)) {
    title = `Meeting with ${title}`;
  }
  if (!title) title = 'Meeting';
  title = title.charAt(0).toUpperCase() + title.slice(1);

  const today = toLocalISODate(now);
  return {
    title: title.slice(0, 200),
    date: due?.date || today,
    startTime: time ? formatMinutes(time.start) : '09:00',
    endTime: time ? formatMinutes(time.end) : '10:00',
    notes: spoken.slice(0, 1000),
  };
}
