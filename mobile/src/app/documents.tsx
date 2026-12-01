import { useEffect, useState } from 'react';

import { Button, Card, Empty, Loader, Row, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtMoney } from '@/lib/format';
import { relievingLetterHtml, salarySlipHtml, sharePdf, type SlipSettings } from '@/lib/pdf';
import { colors } from '@/lib/theme';
import type { SalarySlip } from '@/lib/types';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface Letter {
  id: string;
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

export default function Documents() {
  const [slips, setSlips] = useState<SalarySlip[]>([]);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [settings, setSettings] = useState<SlipSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<SalarySlip[]>('/api/payroll/slips'),
      api.get<Letter[]>('/api/relieving-letters'),
      api.get<SlipSettings>('/api/payroll/settings').catch(() => null),
    ])
      .then(([s, l, cfg]) => {
        setSlips(Array.isArray(s) ? s : []);
        setLetters(Array.isArray(l) ? l : []);
        setSettings(cfg);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load documents'))
      .finally(() => setLoading(false));
  }, []);

  const share = async (id: string, html: () => string) => {
    setBusy(id);
    setError(null);
    try {
      await sharePdf(html());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create PDF');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && slips.length === 0 && letters.length === 0 ? (
        <Empty message="No documents available." />
      ) : null}

      {slips.length > 0 ? <T variant="h2">Salary slips</T> : null}
      {slips.map((slip) => (
        <Card key={slip.id} style={{ paddingVertical: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600' }}>
              {MONTHS[(slip.month ?? 1) - 1]} {slip.year}
            </T>
            <T style={{ fontWeight: '700', color: colors.brand }}>
              {fmtMoney(slip.salaryBreakup?.netSalary)}
            </T>
          </Row>
          <T variant="muted" style={{ fontSize: 13 }}>
            {slip.paidDays}/{slip.totalDaysInMonth} paid days
            {slip.slipNumber ? ` · ${slip.slipNumber}` : ''}
          </T>
          <Button
            title="Share PDF"
            variant="secondary"
            loading={busy === slip.id}
            onPress={() => void share(slip.id, () => salarySlipHtml(slip, settings))}
            style={{ alignSelf: 'flex-start', paddingHorizontal: 14 }}
          />
        </Card>
      ))}

      {letters.length > 0 ? (
        <T variant="h2" style={{ marginTop: 8 }}>
          Relieving letters
        </T>
      ) : null}
      {letters.map((letter) => (
        <Card key={letter.id} style={{ paddingVertical: 12 }}>
          <T style={{ fontWeight: '600' }}>{letter.letterNumber}</T>
          <T variant="muted" style={{ fontSize: 13 }}>
            {[letter.employeeDesignation, letter.employeeDepartment].filter(Boolean).join(' · ')}
          </T>
          <T variant="muted" style={{ fontSize: 13 }}>
            Issued {fmtDate(letter.issueDate)} · Last day {fmtDate(letter.dateOfLeaving)}
          </T>
          <Button
            title="Share PDF"
            variant="secondary"
            loading={busy === letter.id}
            onPress={() => void share(letter.id, () => relievingLetterHtml(letter, settings))}
            style={{ alignSelf: 'flex-start', paddingHorizontal: 14 }}
          />
        </Card>
      ))}
    </Screen>
  );
}
