/** Receipt photos live in memory only, until their items are confirmed. */
const urls = new Map<string, string>();

export function keepPhoto(receiptId: string, file: Blob) {
  dropPhoto(receiptId);
  urls.set(receiptId, URL.createObjectURL(file));
}

export function photoUrl(receiptId: string): string | null {
  return urls.get(receiptId) ?? null;
}

export function dropPhoto(receiptId: string) {
  const url = urls.get(receiptId);
  if (url) URL.revokeObjectURL(url);
  urls.delete(receiptId);
}
