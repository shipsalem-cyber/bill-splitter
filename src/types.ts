/** Whole cents. Never a decimal. */
export type Cents = number;

export interface Person { id: string; name: string }

export interface Item {
  id: string;
  name: string;
  /** null while the price is unknown */
  cents: Cents | null;
  /** How many units the line covers; `cents` is the price of the whole line. */
  quantity: number;
  personIds: string[];
  doubtful: boolean;
}

export type Tip =
  | { kind: 'none' }
  | { kind: 'percent'; percent: number }
  | { kind: 'amount'; cents: Cents };

export interface Receipt {
  id: string;
  /** Read from a photo, so lines may be missing or misread */
  scanned: boolean;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  items: Item[];
  taxCents: Cents;
  taxIncluded: boolean;
  /** The user chose taxIncluded, so it is no longer worked out from the totals. */
  taxIncludedByHand: boolean;
  serviceCents: Cents;
  discountCents: Cents;
  printedTotalCents: Cents | null;
  /** The user chose to go on although the total differs, or could not be read */
  mismatchAccepted: boolean;
  tip: Tip;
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
