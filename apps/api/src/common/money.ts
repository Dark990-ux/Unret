/**
 * The largest amount the app accepts, in minor units (999,999.99 in RON, EUR…): also the most card payment
 * providers can charge at once, and far below what the database columns can hold.
 */
export const MAX_MONEY_MINOR = 99_999_999;
