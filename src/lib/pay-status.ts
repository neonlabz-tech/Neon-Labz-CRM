export type PayStatus = { label: "Not paid yet" | "Part paid" | "Fully paid" | "Cancelled" | "No price" | "Special (free)"; tone: "info" | "warning" | "success" | "danger" };

/** What a client has paid, in plain words. The same names are used in Clients, Finance and the installments. */
export function payStatus({ cancelled = false, price, paid }: { cancelled?: boolean; price: number; paid: number }): PayStatus {
  if (cancelled) return { label: "Cancelled", tone: "danger" };
  if (paid <= 0) return { label: "Not paid yet", tone: "info" };
  // Half a cent of rounding never leaves a paid client "Part paid".
  return price - paid > 0.004 ? { label: "Part paid", tone: "warning" } : { label: "Fully paid", tone: "success" };
}
