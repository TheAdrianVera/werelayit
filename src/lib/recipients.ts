export type DetailField = {
  label: string;
  value: string;
  href?: string;
};

/** Shown above the detail list: phone, address, and bag count. */
export const SUMMARY_FIELD_LABELS = new Set([
  "Phone",
  "Address",
  "Saturday Bag Count",
]);

export type DetailRecipient = {
  name: string;
  phone: string;
  address: string;
  bagCount: string;
  /** Column A route group (A, B, AB, BA, etc.) */
  group: string;
  fields: DetailField[];
};
