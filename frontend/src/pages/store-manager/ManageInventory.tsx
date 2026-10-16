import { useEffect, useState } from "react";
import api from "../../api/axios";

type Inventory = {
  id: string;
  product: string;
  product_name: string;
  product_slug: string;
  stock: number;
  reorder_level: number;
  is_low: boolean;
  updated_at: string;
};

export default function ManageInventory() {
  const [rows, setRows] = useState<Inventory[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [editing, setEditing] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/inventory/", {
        params: lowOnly ? { low_only: "true" } : {},
      });
      setRows(data);
      setErr("");
    } catch {
      setErr("Could not load inventory.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [lowOnly]);

  const save = async (row: Inventory) => {
    const newStock = editing[row.id] ?? String(row.stock);
    
    // Ensure we send a valid number to Django
    const stockNumber = Number(newStock);
    if (isNaN(stockNumber) || newStock.trim() === "") {
      setErr("Stock must be a valid number.");
      return;
    }

    try {
      await api.patch(`/store/inventory/${row.id}/`, { stock: stockNumber });
      setEditing((e) => {
        const { [row.id]: _, ...rest } = e;
        return rest;
      });
      setErr("");
      load();
    } catch (error: any) {
      // Show the actual error from Django if available
      const detail = error.response?.data?.stock?.[0] || error.response?.data?.detail || error.response?.data?.error;
      setErr(detail ? `Update failed: ${detail}` : "Could not update stock.");
    }
  };

  return (
    <div className="p-4 md:p-6 w-full">
      <div className="flex items-center justify-between mb-4">
        <h5 className="text-xl font-bold">Inventory</h5>
        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 cursor-pointer">
          <input
            type="checkbox"
            checked={lowOnly}
            onChange={(e) => setLowOnly(e.target.checked)}
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          Show low-stock only
        </label>
      </div>

      {err && (
        <p className="text-red-600 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 mb-4 break-words">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500 text-sm">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-gray-500 text-sm">No inventory records.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 text-xs uppercase text-gray-500">
              <tr>
                <th className="text-left p-2 font-medium">Product</th>
                <th className="text-right p-2 font-medium">Stock</th>
                <th className="text-right p-2 font-medium">Reorder</th>
                <th className="text-center p-2 font-medium">Status</th>
                <th className="text-right p-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {rows.map((r) => {
                const editVal = editing[r.id];
                return (
                  <tr
                    key={r.id}
                    className="hover:bg-gray-50 dark:hover:bg-gray-800/50"
                  >
                    <td className="p-2 font-medium">{r.product_name}</td>
                    <td className="p-2 text-right">
                      <input
                        type="number"
                        value={editVal ?? r.stock}
                        onChange={(e) =>
                          setEditing({ ...editing, [r.id]: e.target.value })
                        }
                        className="w-16 border rounded px-1.5 py-0.5 text-right text-xs dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                    </td>
                    <td className="p-2 text-right text-gray-500 text-xs">{r.reorder_level}</td>
                    <td className="p-2 text-center">
                      {r.is_low ? (
                        <span className="text-[10px] font-bold uppercase bg-yellow-100 text-yellow-800 px-1.5 py-0.5 rounded">
                          Low
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase bg-green-100 text-green-800 px-1.5 py-0.5 rounded">
                          OK
                        </span>
                      )}
                    </td>
                    <td className="p-2 text-right">
                      {editVal !== undefined && editVal !== String(r.stock) && (
                        <button
                          onClick={() => save(r)}
                          className="text-blue-600 hover:text-blue-800 text-xs font-medium"
                        >
                          Save
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}