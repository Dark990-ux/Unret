import { ValidateBy, ValidationOptions } from 'class-validator';

/**
 * Online payments ("Pay through UNRET", by card, held until the job is done) are off with PAYMENT_PROVIDER=none.
 * Then customers pay the professional directly (cash or card / bank transfer) and the professional confirms it in
 * the app: UNRET handles no money at all. Used for a free launch, before payments are set up.
 */
export const onlinePaymentsOn = () => (process.env.PAYMENT_PROVIDER ?? 'mock') !== 'none';

export const ONLINE_PAYMENTS_OFF = 'Payments through UNRET are not available. Choose cash or card / bank transfer to the professional.';

/** A payment method a customer may choose now: TRANSFER, CASH, and PLATFORM only while online payments are on. */
export function IsPaymentMethod(options?: ValidationOptions) {
  return ValidateBy({
    name: 'isPaymentMethod',
    validator: {
      validate: (v: unknown) => v === 'TRANSFER' || v === 'CASH' || (v === 'PLATFORM' && onlinePaymentsOn()),
      defaultMessage: () => (onlinePaymentsOn() ? 'paymentMethod must be TRANSFER, CASH or PLATFORM' : ONLINE_PAYMENTS_OFF),
    },
  }, options);
}
