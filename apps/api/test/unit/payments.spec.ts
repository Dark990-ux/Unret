import { jobEndsAt, paymentGap, paymentSummary } from '../../src/modules/jobs/jobs.service';

const pay = (o: Partial<{ method: string; status: string; grossMinor: number; refundedMinor: number; payoutStatus: string; kind: string }>) =>
  ({ method: 'CASH', status: 'CONFIRMED', grossMinor: 10000, refundedMinor: 0, payoutStatus: 'NOT_APPLICABLE', kind: 'FULL', ...o }) as any;

describe('payment summary', () => {
  it('nothing paid → unpaid, everything left', () => {
    const s = paymentSummary('CASH', [], 30000);
    expect(s).toMatchObject({ state: 'unpaid', paidMinor: 0, remainingMinor: 30000, awaiting: false });
  });
  it('the customer said "I paid" → awaiting confirmation, still all left', () => {
    const s = paymentSummary('TRANSFER', [pay({ method: 'TRANSFER', status: 'AWAITING_CONFIRMATION', grossMinor: 30000 })], 30000);
    expect(s).toMatchObject({ state: 'awaiting_confirmation', remainingMinor: 30000, awaiting: true });
  });
  it('a confirmed deposit → deposit_paid, rest remaining', () => {
    const s = paymentSummary('CASH', [pay({ grossMinor: 9000, kind: 'DEPOSIT' })], 30000, 9000);
    expect(s).toMatchObject({ state: 'deposit_paid', paidMinor: 9000, remainingMinor: 21000, depositPaid: true });
  });
  it('failed payments do not count', () => {
    expect(paymentSummary('PLATFORM', [pay({ method: 'PLATFORM', status: 'FAILED', grossMinor: 30000 })], 30000).paidMinor).toBe(0);
  });
  it('through UNRET and held → held; refunds lower what was paid', () => {
    expect(paymentSummary('PLATFORM', [pay({ method: 'PLATFORM', status: 'SUCCEEDED', grossMinor: 30000, payoutStatus: 'HELD' })], 30000).state).toBe('held');
    expect(paymentSummary('PLATFORM', [pay({ method: 'PLATFORM', status: 'PARTIALLY_REFUNDED', grossMinor: 30000, refundedMinor: 5000 })], 30000).remainingMinor).toBe(5000);
  });
});

describe('who still has to act after the job (payment follow-up)', () => {
  const s = (method: string, payments: any[]) => paymentGap(method, paymentSummary(method, payments, 30000));
  it('through UNRET, unpaid → only the customer (pay)', () => expect(s('PLATFORM', [])).toEqual({ customer: 'pay' }));
  it('cash, nothing marked → customer says paid AND professional confirms', () => expect(s('CASH', [])).toEqual({ customer: 'mark_paid', professional: 'confirm' }));
  it('transfer, customer said paid → only the professional', () => expect(s('TRANSFER', [pay({ method: 'TRANSFER', status: 'AWAITING_CONFIRMATION', grossMinor: 30000 })])).toEqual({ professional: 'confirm' }));
  it('fully paid → nobody', () => expect(s('CASH', [pay({ grossMinor: 30000 })])).toBeNull());
  it('card payment still processing → wait, nobody is chased', () => expect(s('PLATFORM', [pay({ method: 'PLATFORM', status: 'PENDING', grossMinor: 30000 })])).toBeNull());
});

describe('when a job is over', () => {
  const at = (h: number) => new Date(Date.UTC(2026, 10, 20, h));
  it('the scheduled end', () => expect(jobEndsAt({ completedAt: null, scheduledStartAt: at(9), scheduledEndAt: at(12) })).toEqual(at(12)));
  it('start + 4 hours when no end was set', () => expect(jobEndsAt({ completedAt: null, scheduledStartAt: at(9), scheduledEndAt: null })).toEqual(at(13)));
  it('marked complete earlier than planned → that moment', () => expect(jobEndsAt({ completedAt: at(10), scheduledStartAt: at(9), scheduledEndAt: at(12) })).toEqual(at(10)));
  it('not scheduled and not complete → unknown', () => expect(jobEndsAt({ completedAt: null, scheduledStartAt: null, scheduledEndAt: null })).toBeNull());
});
