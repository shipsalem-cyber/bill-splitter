/** Whole cents. Never a decimal. */
export type Cents = number;

export interface Person { id: string; name: string }

export interface Receipt {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  /** What was paid, with tax and any tip. Null while unknown. */
  totalCents: Cents | null;
  /** The total was read from a photo, and nothing on the receipt confirmed it yet */
  unsure: boolean;
  /** Who shares the total */
  personIds: string[];
  /** Amounts typed for one person. Everyone else on the receipt shares the rest equally. */
  fixed: Record<string, Cents>;
  payerId: string | null;
  imageHash: string | null;
}

export interface Trip {
  id: string;
  name: string;
  currency: string;
  people: Person[];
  receipts: Receipt[];
  updatedAt: number;
}
