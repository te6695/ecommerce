import { useEffect, useState, useCallback } from "react";

export type CartItem = {
  productId: string;
  slug: string;
  name: string;
  price: number;       // in CENTS (integer)
  image: string | null;
  quantity: number;
  stock: number;       // max available stock
};

const STORAGE_KEY = "guest_cart";

function read(): CartItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    // Migrate old carts: default `stock` to Infinity if missing
    return (Array.isArray(raw) ? raw : []).map((it: any) => ({
      ...it,
      price: typeof it.price === "number" ? it.price : Number(it.price) || 0,
      quantity: Math.max(1, Number(it.quantity) || 1),
      stock: typeof it.stock === "number" ? it.stock : Infinity,
    }));
  } catch {
    return [];
  }
}

function write(items: CartItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event("cart-changed"));
}

export function useCart() {
  const [items, setItems] = useState<CartItem[]>(read);

  useEffect(() => {
    const sync = () => setItems(read());
    window.addEventListener("cart-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("cart-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  /** Returns the quantity actually added (0 if capped). */
  const add = useCallback((item: Omit<CartItem, "quantity">, qty = 1): number => {
    const current = read();
    const existing = current.find((c) => c.productId === item.productId);
    const cap = Math.max(0, item.stock ?? Infinity);

    if (existing) {
      existing.stock = cap;
      const before = existing.quantity;
      existing.quantity = Math.min(cap, before + qty);
      write(current);
      return existing.quantity - before;
    }

    if (cap <= 0) return 0;
    const added = Math.min(cap, qty);
    current.push({ ...item, quantity: added });
    write(current);
    return added;
  }, []);

  const remove = useCallback((productId: string) => {
    write(read().filter((c) => c.productId !== productId));
  }, []);

  const setQty = useCallback((productId: string, qty: number) => {
    const current = read();
    const idx = current.findIndex((c) => c.productId === productId);
    if (idx === -1) return;

    if (qty <= 0) {
      current.splice(idx, 1);
      write(current);
      return;
    }

    const cap = Math.max(1, current[idx].stock ?? Infinity);
    current[idx].quantity = Math.min(cap, Math.max(1, Math.floor(qty)));
    write(current);
  }, []);

  const clear = useCallback(() => write([]), []);

  // total & count are in CENTS now
  const total = items.reduce((s, c) => s + c.price * c.quantity, 0);
  const count = items.reduce((s, c) => s + c.quantity, 0);

  return { items, add, remove, setQty, clear, total, count };
}