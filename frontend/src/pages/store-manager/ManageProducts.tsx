import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../../api/axios";
import { Plus, Search, X, ChevronLeft, ChevronRight } from "lucide-react";

type Category = { id: string; name: string; slug: string };

type Product = {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: string;
  discount_price: string | null;
  brand: string;
  tags: string;
  category_slug: string | null;
  primary_image: string | null;
  stock: number;
  is_active: boolean;
  availability?: {
    state: "in" | "low" | "out";
    stock: number;
    reorder_level: number;
    can_buy: boolean;
  };
};

type ProductDetail = Product & {
  images: { id: string; image: string; is_primary: boolean }[];
  category?: string | null;
  name_am?: string;
  description_am?: string;
};

export default function ManageProducts() {
  const [params, setParams] = useSearchParams();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<ProductDetail | null>(null);

  const [showForm, setShowForm] = useState(false);

  const [totalCount, setTotalCount] = useState(0);
  const page = parseInt(params.get("page") || "1", 10);
  const categoryFilter = params.get("category") || "";
  const searchFilter = params.get("search") || "";
  const pageSize = 20;

  const [form, setForm] = useState({
    name: "",
    name_am: "",
    description: "",
    description_am: "",
    price: "",
    discount_price: "",
    brand: "",
    tags: "",
    category: "",
    stock: "0",
    reorder_level: "5",
    is_active: true,
  });
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get("/store/products/", {
          params: {
            page,
            page_size: pageSize,
            category: categoryFilter,
            search: searchFilter,
          },
        }),
        api.get("/store/categories/"),
      ]);
      setProducts(prodRes.data.results);
      setTotalCount(prodRes.data.count);
      setCategories(catRes.data);
      setErr("");
    } catch {
      setErr("Could not load products/categories.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [page, categoryFilter, searchFilter]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.set("page", "1");
    setParams(next);
  };

  const resetForm = () => {
    setEditing(null);
    setForm({
      name: "",
      name_am: "",
      description: "",
      description_am: "",
      price: "",
      discount_price: "",
      brand: "",
      tags: "",
      category: "",
      stock: "0",
      reorder_level: "5",
      is_active: true,
    });
    setImageFiles([]);
    setShowForm(false);
  };

  const startEdit = async (p: Product) => {
    try {
      const { data } = await api.get(`/store/products/${p.slug}/`);
      setEditing(data);
      setForm({
        name_am: data.name_am ?? "",
        description_am: data.description_am ?? "",
        name: data.name,
        description: data.description || "",
        price: data.price,
        discount_price: data.discount_price || "",
        brand: data.brand || "",
        tags: data.tags || "",
        category: categories.find((c) => c.slug === data.category_slug)?.id || "",
        // ✅ Correctly read stock and reorder_level from availability object
        stock: String(data.availability?.stock ?? data.stock ?? 0),
        reorder_level: String(data.availability?.reorder_level ?? 5),
        is_active: data.is_active ?? true,
      });
      setImageFiles([]);
      setShowForm(true);
    } catch {
      setErr("Could not load product detail.");
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");

    if (form.discount_price) {
      const price = parseFloat(form.price);
      const discount = parseFloat(form.discount_price);
      if (isNaN(price) || isNaN(discount)) {
        setErr("Price and Discount must be valid numbers.");
        return;
      }
      if (discount > price) {
        setErr("Discount price cannot be greater than the regular price.");
        return;
      }
      if (discount < 0) {
        setErr("Discount price cannot be negative.");
        return;
      }
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", form.name);
      fd.append("description", form.description);
      fd.append("name_am", form.name_am);
      fd.append("description_am", form.description_am);
      fd.append("price", form.price);
      if (form.discount_price) fd.append("discount_price", form.discount_price);
      fd.append("brand", form.brand);
      fd.append("tags", form.tags);
      if (form.category) fd.append("category", form.category);
      fd.append("stock", form.stock);
      fd.append("reorder_level", form.reorder_level);
      
      // ✅ Use "1" / "0" instead of "true" / "false" to guarantee backend parsing
      fd.append("is_active", form.is_active ? "1" : "0");

      let saved: ProductDetail;
      if (editing) {
        const { data } = await api.patch(
          `/store/products/manage/${editing.id}/`,
          fd,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
        saved = data;
      } else {
        const { data } = await api.post("/store/products/create/", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        saved = data;
      }

      for (let i = 0; i < imageFiles.length; i++) {
        const imgFd = new FormData();
        imgFd.append("image", imageFiles[i]);
        imgFd.append("is_primary", i === 0 && !editing ? "true" : "false");
        await api.post(`/store/products/manage/${saved.id}/images/`, imgFd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }
      resetForm();
      load();
    } catch (e: any) {
      const d = e.response?.data;
      setErr(
        d?.detail ||
        d?.name?.[0] ||
        d?.price?.[0] ||
        d?.discount_price?.[0] ||
        JSON.stringify(d) ||
        "Save failed."
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Product) => {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/store/products/manage/${p.id}/`);
      load();
    } catch {
      setErr("Could not delete product.");
    }
  };

  const removeImage = async (imageId: number | string) => {
    if (!editing) return;
    if (!confirm("Remove this image? This cannot be undone.")) return;

    try {
      await api.delete(
        `/store/products/manage/${editing.id}/images/${imageId}/`
      );
      const { data } = await api.get(`/store/products/${editing.slug}/`);
      setEditing(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not remove image.");
    }
  };

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <div className="p-3 md:p-4 w-full flex flex-col h-[calc(100vh-64px)]">
      {/* ---------- TOOLBAR ---------- */}
      <div className="pb-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h4 className="text-lg font-bold">Products</h4>
              <span className="text-[10px] text-gray-500 bg-gray-200 dark:bg-gray-800 px-1.5 py-0.5 rounded-full">
                {totalCount}
              </span>
            </div>
            <button
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
              className="flex items-center gap-1 bg-blue-600 text-white px-2.5 py-1 rounded text-xs hover:bg-blue-700 transition-colors"
            >
              <Plus size={14} /> Create
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search
                className="absolute left-2 top-1.5 text-gray-400"
                size={14}
              />
              <input
                type="text"
                placeholder="Search..."
                value={searchFilter}
                onChange={(e) => updateParam("search", e.target.value)}
                className="w-full pl-7 pr-2 py-1 border rounded text-xs bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 flex-1 scrollbar-hide">
              <button
                onClick={() => updateParam("category", "")}
                className={`whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                  !categoryFilter
                    ? "bg-blue-600 text-white"
                    : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
                }`}
              >
                All
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  onClick={() => updateParam("category", c.slug)}
                  className={`whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                    categoryFilter === c.slug
                      ? "bg-blue-600 text-white"
                      : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ---------- MAIN CONTENT ---------- */}
      <div
        className={`flex-1 overflow-hidden grid gap-4 mt-3 ${
          showForm ? "lg:grid-cols-[1fr_360px]" : "grid-cols-1"
        }`}
      >
        {/* TABLE */}
        <div className="flex flex-col h-full overflow-hidden">
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">
              Loading…
            </div>
          ) : products.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-500 text-sm border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-lg">
              <p>No products found.</p>
              {(searchFilter || categoryFilter) && (
                <button
                  onClick={() => setParams({ page: "1" })}
                  className="text-blue-600 hover:underline mt-2"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-auto border border-gray-200 dark:border-gray-800 rounded-lg bg-white dark:bg-gray-900">
              <table className="w-full text-xs relative">
                <thead className="bg-gray-50 dark:bg-gray-800 text-[10px] uppercase text-gray-500 sticky top-0 z-10 shadow-sm">
                  <tr>
                    <th className="text-center p-2 font-medium w-10">#</th>
                    <th className="text-left p-2 font-medium">Product</th>
                    <th className="text-left p-2 font-medium hidden md:table-cell">
                      Category
                    </th>
                    <th className="text-right p-2 font-medium">Price</th>
                    <th className="text-right p-2 font-medium">Stock</th>
                    <th className="text-right p-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {products.map((p, idx) => (
                    <tr
                      key={p.id}
                      className={`transition-colors ${
                        p.is_active === false
                          ? "opacity-60 bg-gray-50 dark:bg-gray-800/30"
                          : "hover:bg-gray-50 dark:hover:bg-gray-800/50"
                      }`}
                    >
                      <td className="p-2 text-center text-gray-500 text-[11px] font-mono">
                        {(page - 1) * pageSize + idx + 1}
                      </td>

                      <td className="p-2">
                        <div className="flex items-center gap-2">
                          {p.primary_image ? (
                            <img
                              src={p.primary_image}
                              alt={p.name}
                              className="w-8 h-8 object-cover rounded border border-gray-200 dark:border-gray-700"
                            />
                          ) : (
                            <div className="w-8 h-8 bg-gray-100 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-400 text-[9px]">
                              N/A
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="font-medium text-gray-900 dark:text-gray-100 truncate">
                                {p.name}
                              </span>
                              {p.is_active === false && (
                                <span className="text-[9px] bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-1 py-0.5 rounded uppercase">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-gray-500 truncate">
                              {p.brand || "—"}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="p-2 hidden md:table-cell">
                        <span className="text-[10px] bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">
                          {p.category_slug || "—"}
                        </span>
                      </td>

                      <td className="p-2 text-right">
                        {p.discount_price ? (
                          <>
                            <div className="font-medium text-gray-900 dark:text-gray-100">
                              {p.discount_price}
                            </div>
                            <div className="text-[10px] text-gray-500 line-through">
                              {p.price}
                            </div>
                          </>
                        ) : (
                          <div className="font-medium text-gray-900 dark:text-gray-100">
                            {p.price}
                          </div>
                        )}
                      </td>

                      <td className="p-2 text-right">
                        <span
                          className={`inline-flex items-center justify-center min-w-[1.75rem] px-1.5 py-0.5 rounded text-[11px] font-bold ${
                            p.stock === 0
                              ? "bg-red-100 text-red-700"
                              : p.stock < 10
                              ? "bg-yellow-100 text-yellow-700"
                              : "bg-green-100 text-green-700"
                          }`}
                        >
                          {p.stock}
                        </span>
                      </td>

                      <td className="p-2 text-right whitespace-nowrap">
                        <button
                          onClick={() => startEdit(p)}
                          className="text-blue-600 hover:text-blue-800 mr-2 text-[11px] font-medium px-1.5 py-0.5 rounded hover:bg-blue-50"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => remove(p)}
                          className="text-red-600 hover:text-red-800 text-[11px] font-medium px-1.5 py-0.5 rounded hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!loading && totalPages > 1 && (
            <div className="flex items-center justify-between pt-3 pb-1 shrink-0">
              <span className="text-[11px] text-gray-500">
                Page <strong>{page}</strong> / <strong>{totalPages}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={page <= 1}
                  onClick={() => updateParam("page", String(page - 1))}
                  className="flex items-center gap-1 px-2 py-1 rounded border border-gray-300 dark:border-gray-700 text-xs disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <ChevronLeft size={12} /> Prev
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => updateParam("page", String(page + 1))}
                  className="flex items-center gap-1 px-2 py-1 rounded border border-gray-300 dark:border-gray-700 text-xs disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  Next <ChevronRight size={12} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* FORM */}
        {showForm && (
          <aside className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg shadow-lg flex flex-col h-full overflow-hidden animate-in slide-in-from-right-4 duration-200">
            <div className="flex justify-between items-center px-3 py-2.5 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
              <h2 className="font-semibold text-sm">
                {editing ? `Edit: ${editing.name}` : "New Product"}
              </h2>
              <button
                onClick={resetForm}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {err && (
                <p className="text-red-600 text-xs mb-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 break-words">
                  {err}
                </p>
              )}

              <form onSubmit={submit} className="space-y-3">
                <Field
                  label="Product Name"
                  value={form.name}
                  onChange={(v) => setForm({ ...form, name: v })}
                  required
                />
                <Field
                  label="ስም (አማርኛ)"
                  value={form.name_am}
                  onChange={(v) => setForm({ ...form, name_am: v })}
                  placeholder="ለምሳሌ፡ ስልክ"
                />

                <div className="grid grid-cols-2 gap-2">
                  <Field
                    label="Brand"
                    value={form.brand}
                    onChange={(v) => setForm({ ...form, brand: v })}
                  />
                  <Field
                    label="Tags"
                    value={form.tags}
                    onChange={(v) => setForm({ ...form, tags: v })}
                    placeholder="tag1, tag2"
                  />
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    Category
                  </span>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
                  >
                    <option value="">— Uncategorized —</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <Field
                    label="Price (ETB)"
                    type="number"
                    value={form.price}
                    onChange={(v) => setForm({ ...form, price: v })}
                    required
                  />
                  <Field
                    label="Discount Price"
                    type="number"
                    value={form.discount_price}
                    onChange={(v) =>
                      setForm({ ...form, discount_price: v })
                    }
                    placeholder="≤ price"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Field
                    label="Stock"
                    type="number"
                    value={form.stock}
                    onChange={(v) => setForm({ ...form, stock: v })}
                  />
                  <Field
                    label="Reorder Level"
                    type="number"
                    value={form.reorder_level}
                    onChange={(v) => setForm({ ...form, reorder_level: v })}
                  />
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    Description
                  </span>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) =>
                      setForm({ ...form, description: e.target.value })
                    }
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    መግለጫ (አማርኛ)
                  </span>
                  <textarea
                    rows={2}
                    value={form.description_am}
                    onChange={(e) =>
                      setForm({ ...form, description_am: e.target.value })
                    }
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>

                <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
                  <label className="block mb-2">
                    <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                      {editing ? "Add more images" : "Images (first is primary)"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) =>
                        setImageFiles(Array.from(e.target.files || []))
                      }
                      className="mt-1 w-full text-xs text-gray-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 transition-colors"
                    />
                  </label>

                  {editing && editing.images && editing.images.length > 0 && (
                    <div>
                      <p className="text-[10px] text-gray-500 mb-1.5">
                        Current Images
                      </p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {editing.images.map((img) => (
                          <div key={img.id} className="relative group aspect-square">
                            <img
                              src={img.image}
                              alt="product"
                              className="w-full h-full object-cover rounded border border-gray-200 dark:border-gray-700"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src =
                                  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Crect width='80' height='80' fill='%23f3f4f6'/%3E%3Ctext x='50%25' y='50%25' font-size='10' text-anchor='middle' dy='.3em' fill='%23999'%3ENo image%3C/text%3E%3C/svg%3E";
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => removeImage(img.id)}
                              className="absolute -top-1.5 -right-1.5 bg-red-600 text-white text-[10px] w-5 h-5 flex items-center justify-center rounded-full shadow hover:bg-red-700 transition-colors"
                              title="Delete this image"
                              aria-label="Delete image"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800/50 p-2 rounded border border-gray-100 dark:border-gray-800">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={form.is_active}
                    onChange={(e) =>
                      setForm({ ...form, is_active: e.target.checked })
                    }
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                  />
                  <label
                    htmlFor="isActive"
                    className="text-xs font-medium text-gray-700 dark:text-gray-300 cursor-pointer"
                  >
                    Product is Active
                  </label>
                </div>

                <div className="flex gap-2 pt-1 pb-4">
                  <button
                    disabled={saving}
                    className="flex-1 bg-blue-600 text-white py-1.5 rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
                  >
                    {saving ? "Saving…" : editing ? "Save" : "Create"}
                  </button>
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3 py-1.5 border rounded text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
        {label}
      </span>
      <input
        type={type}
        value={value}
        required={required}
        placeholder={placeholder}
        step={type === "number" ? "0.01" : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
      />
    </label>
  );
}