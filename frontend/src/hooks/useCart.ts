import { useEffect, useState, useCallback } from "react";

export type CartItem = {
  productId: string;
  slug: string;
  name: string;
  price: number;
  image: string | null;
  quantity: number;
};

const STORAGE_KEY = "guest_cart";

function read(): CartItem[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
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

  // Sync across tabs and components
  useEffect(() => {
    const sync = () => setItems(read());
    window.addEventListener("cart-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("cart-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const add = useCallback((item: Omit<CartItem, "quantity">, qty = 1) => {
    const current = read();
    const existing = current.find((c) => c.productId === item.productId);
    if (existing) existing.quantity += qty;
    else current.push({ ...item, quantity: qty });
    write(current);
  }, []);

  const remove = useCallback((productId: string) => {
    write(read().filter((c) => c.productId !== productId));
  }, []);

  const setQty = useCallback((productId: string, qty: number) => {
    const current = read().map((c) =>
      c.productId === productId ? { ...c, quantity: Math.max(1, qty) } : c
    );
    write(current);
  }, []);

  const clear = useCallback(() => write([]), []);

  const total = items.reduce((s, c) => s + c.price * c.quantity, 0);
  const count = items.reduce((s, c) => s + c.quantity, 0);

  return { items, add, remove, setQty, clear, total, count };
}