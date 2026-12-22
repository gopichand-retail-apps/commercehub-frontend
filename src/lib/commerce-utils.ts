import { z } from "zod";

const MAX_QUANTITY = 20;
export const cartQuantitySchema = z.number().int().min(1).max(MAX_QUANTITY);
const savedCartSchema = z.record(z.string(), cartQuantitySchema);
export function cartLimit(stock: number) {
  return Math.min(MAX_QUANTITY, stock);
}
const CART_STORAGE_KEY = "commercehub.cart.v1";
const CART_CHANGED_EVENT = "commercehub:cart-changed";
const EMPTY_CART_SNAPSHOT = "{}";

export function formatMoney(amountMinor: number, currency = "USD", locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amountMinor / 100);
}

export function subscribeToCart(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", listener);
  window.addEventListener(CART_CHANGED_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CART_CHANGED_EVENT, listener);
  };
}

export function getSavedCartSnapshot(): string {
  try {
    return window.localStorage.getItem(CART_STORAGE_KEY) ?? EMPTY_CART_SNAPSHOT;
  } catch {
    return EMPTY_CART_SNAPSHOT;
  }
}

export function getEmptyCartSnapshot(): string {
  return EMPTY_CART_SNAPSHOT;
}

export function parseSavedCart(snapshot: string): Record<string, number> {
  return recoverCart(snapshot).cart;
}

export function recoverCart(snapshot: string, products?: readonly { id: string; stockQuantity: number }[]) {
  try {
    const entries = z.record(z.string(), z.unknown()).parse(JSON.parse(snapshot));
    const lines: [string, number][] = [];
    let corrected = false;
    for (const [id, value] of Object.entries(entries)) {
      const valid = cartQuantitySchema.safeParse(value);
      const stock = products ? (products.find((product) => product.id === id)?.stockQuantity ?? 0) : MAX_QUANTITY;
      const quantity = valid.success ? Math.min(valid.data, cartLimit(stock)) : 0;
      if (quantity > 0) lines.push([id, quantity]);
      if (!quantity || quantity !== value) corrected = true;
    }
    return { cart: Object.fromEntries(lines), corrected };
  } catch {
    return { cart: {} as Record<string, number>, corrected: true };
  }
}

export function writeSavedCart(cart: Record<string, number>): boolean {
  try {
    if (!savedCartSchema.safeParse(cart).success) return false;
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    window.dispatchEvent(new Event(CART_CHANGED_EVENT));
    return true;
  } catch {
    return false;
  }
}
