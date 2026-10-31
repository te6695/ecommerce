
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../../api/axios";
import { Plus, Search, X, ChevronLeft, ChevronRight, Trash2, Video, Image as ImgIcon } from "lucide-react";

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

type Variant = {
  id: string;
  color: string;
  color_hex: string;
  size: string;
  sku: string;
  price_override: string | null;
  stock: number;
  is_active: boolean;
};

type MediaItem = {
  id: string;
  media_type: "image" | "video";
  url: string;
  alt_text: string;
  is_overlay: boolean;
  overlay_x: number;
  overlay_y: number;
  overlay_width: number;
  is_primary: boolean;
  order: number;
};

type ProductDetail = Product & {
  images: { id: string; image: string; is_primary: boolean }[];
  variants: Variant[];
  media: MediaItem[];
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

  // ---------- variants state ----------
  const [variantDraft, setVariantDraft] = useState({
    color: "",
    color_hex: "#000000",
    size: "",
    sku: "",
    price_override: "",
    stock: "0",
  });
  const [variantBusy, setVariantBusy] = useState(false);

  // ---------- media state ----------
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [mediaIsOverlay, setMediaIsOverlay] = useState(false);
  const [mediaOverlayX, setMediaOverlayX] = useState("0.82");
  const [mediaOverlayY, setMediaOverlayY] = useState("0.08");
  const [mediaOverlayW, setMediaOverlayW] = useState("0.16");
  const [mediaBusy, setMediaBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get("/store/products/", {
          params: { page, page_size: pageSize, category: categoryFilter, search: searchFilter },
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
    setVariantDraft({ color: "", color_hex: "#000000", size: "", sku: "", price_override: "", stock: "0" });
    setMediaFile(null);
    setMediaType("image");
    setMediaIsOverlay(false);
    setMediaOverlayX("0.82");
    setMediaOverlayY("0.08");
    setMediaOverlayW("0.16");
    setShowForm(false);
    setErr("");
  };

  const startEdit = async (p: Product) => {
    try {
      setErr("");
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
        stock: String(data.availability?.stock ?? data.stock ?? 0),
        reorder_level: String(data.availability?.reorder_level ?? 5),
        is_active: data.is_active ?? true,
      });
      setImageFiles([]);
      setShowForm(true);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load product detail.");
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
      fd.append("is_active", form.is_active ? "1" : "0");

      let saved: ProductDetail;
      if (editing) {
        const { data } = await api.patch(`/store/products/manage/${editing.id}/`, fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        saved = data;
      } else {
        const { data } = await api.post("/store/products/create/", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        saved = data;
      }

      // Upload selected images right away upon product creation or editing
      for (let i = 0; i < imageFiles.length; i++) {
        const imgFd = new FormData();
        imgFd.append("image", imageFiles[i]);
        imgFd.append("is_primary", i === 0 && !editing ? "true" : "false");
        await api.post(`/store/products/manage/${saved.id}/images/`, imgFd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      // after create → refresh and switch to edit view so variant/media editors appear
      if (!editing) {
        const { data } = await api.get(`/store/products/${saved.slug}/`);
        setEditing(data);
        setShowForm(true);
      } else {
        // refresh editing copy
        const { data } = await api.get(`/store/products/${editing.slug}/`);
        setEditing(data);
      }
      load();
    } catch (e: any) {
      const d = e.response?.data;
      setErr(
        d?.detail || d?.name?.[0] || d?.price?.[0] || d?.discount_price?.[0] ||
          JSON.stringify(d) || "Save failed."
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
      await api.delete(`/store/products/manage/${editing.id}/images/${imageId}/`);
      const { data } = await api.get(`/store/products/${editing.slug}/`);
      setEditing(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not remove image.");
    }
  };

  // ---------- variant actions ----------
  const addVariant = async () => {
    if (!editing) return;
    setVariantBusy(true);
    setErr("");
    try {
      const payload: any = {
        color: variantDraft.color,
        color_hex: variantDraft.color_hex,
        size: variantDraft.size,
        sku: variantDraft.sku,
        stock: parseInt(variantDraft.stock || "0", 10),
        is_active: true,
      };
      if (variantDraft.price_override) payload.price_override = variantDraft.price_override;
      await api.post(`/store/products/manage/${editing.id}/variants/`, payload);
      const { data } = await api.get(`/store/products/${editing.slug}/`);
      setEditing(data);
      setVariantDraft({ color: "", color_hex: "#000000", size: "", sku: "", price_override: "", stock: "0" });
    } catch (e: any) {
      setErr(e?.response?.data?.error || JSON.stringify(e?.response?.data) || "Could not add variant.");
    } finally {
      setVariantBusy(false);
    }
  };

  const updateVariant = async (v: Variant, patch: Partial<Variant>) => {
    if (!editing) return;
    try {
      await api.patch(`/store/products/manage/${editing.id}/variants/${v.id}/`, patch);
      const { data } = await api.get(`/store/products/${editing.slug}/`);
      setEditing(data);
    } catch (e: any) {
      setErr(e?.response?.data?.error || "Could not update variant.");
    }
  };

  const deleteVariant = async (v: Variant) => {
    if (!editing) return;
    if (!confirm(`Delete variant ${v.color} / ${v.size}?`)) return;
    try {
      await api.delete(`/store/products/manage/${editing.id}/variants/${v.id}/`);
      const { data } = await api.get(`/store/products/${editing.slug}/`);
      setEditing(data);
    } catch (e: any) {
      setErr(e?.response?.data?.error || "Could not delete variant.");
    }
  };

  // ---------- media actions ----------
  const uploadMedia = async () => {
    if (!editing || !mediaFile) return;
    setMediaBusy(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("file", mediaFile);
      fd.append("media_type", mediaType);
      fd.append("is_overlay", mediaIsOverlay ? "true" : "false");
      if (mediaType === "image" && mediaIsOverlay) {
        fd.append("overlay_x", mediaOverlayX);
        fd.append("overlay_y", mediaOverlayY);
        fd.append("overlay_width", mediaOverlayW);
      }
      await api.post(`/store/products/manage/${editing.id}/media/`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const { data } = await api.get(`/store/products/${editing.slug}/`);
      setEditing(data);
      setMediaFile(null);
      setMediaIsOverlay(false);
    } catch (e: any) {
      const d = e?.response?.data;
      const msg =
        (typeof d === "string" && d) ||
        d?.file?.[0] ||
        d?.media_type?.[0] ||
        d?.is_overlay?.[0] ||
        d?.detail ||
        d?.error ||
        (d && JSON.stringify(d)) ||
        e?.message ||
        "Could not upload media.";
      setErr(`Upload failed: ${msg}`);
    } finally {
      setMediaBusy(false);
    }
  };

  const deleteMedia = async (m: MediaItem) => {
    if (!editing) return;
    if (!confirm("Delete this media file?")) return;
    try {
      await api.delete(`/store/products/manage/${editing.id}/media/${m.id}/`);
      const { data } = await api.get(`/store/products/${editing.slug}/`);
      setEditing(data);
    } catch (e: any) {
      const d = e?.response?.data;
      setErr(
        (typeof d === "string" && d) ||
          d?.detail ||
          d?.error ||
          (d && JSON.stringify(d)) ||
          "Could not delete media."
      );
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
              <Search className="absolute left-2 top-1.5 text-gray-400" size={14} />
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
          showForm ? "lg:grid-cols-[1fr_400px]" : "grid-cols-1"
        }`}
      >
        {/* TABLE */}
        <div className="flex flex-col h-full overflow-hidden">
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">Loading…</div>
          ) : products.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-500 text-sm border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-lg">
              <p>No products found.</p>
              {(searchFilter || categoryFilter) && (
                <button onClick={() => setParams({ page: "1" })} className="text-blue-600 hover:underline mt-2">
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
                    <th className="text-left p-2 font-medium hidden md:table-cell">Category</th>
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
                              <span className="font-medium text-gray-900 dark:text-gray-100 truncate">{p.name}</span>
                              {p.is_active === false && (
                                <span className="text-[9px] bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-1 py-0.5 rounded uppercase">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-gray-500 truncate">{p.brand || "—"}</div>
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
                            <div className="font-medium text-gray-900 dark:text-gray-100">{p.discount_price}</div>
                            <div className="text-[10px] text-gray-500 line-through">{p.price}</div>
                          </>
                        ) : (
                          <div className="font-medium text-gray-900 dark:text-gray-100">{p.price}</div>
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
              <h2 className="font-semibold text-sm">{editing ? `Edit: ${editing.name}` : "New Product"}</h2>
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
                <Field label="Product Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} required />
                <Field
                  label="ስም (አማርኛ)"
                  value={form.name_am}
                  onChange={(v) => setForm({ ...form, name_am: v })}
                  placeholder="ለምሳሌ፡ ስልክ"
                />

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Brand" value={form.brand} onChange={(v) => setForm({ ...form, brand: v })} />
                  <Field label="Tags" value={form.tags} onChange={(v) => setForm({ ...form, tags: v })} placeholder="tag1, tag2" />
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Category</span>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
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

                {/* Product Image Input field inside add/edit product form */}
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Product Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => setImageFiles(Array.from(e.target.files || []))}
                    className="mt-1 w-full text-xs text-gray-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                  />
                  {imageFiles.length > 0 && (
                    <span className="text-[10px] text-emerald-600 font-medium block mt-1">
                      {imageFiles.length} image(s) selected
                    </span>
                  )}
                </label>

                {/* Show existing images list if editing */}
                {editing && editing.images && editing.images.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Existing Images</span>
                    <div className="flex flex-wrap gap-1.5">
                      {editing.images.map((img) => (
                        <div key={img.id} className="relative group w-12 h-12">
                          <img
                            src={img.image}
                            alt="product"
                            className="w-full h-full object-cover rounded border border-gray-200 dark:border-gray-700"
                          />
                          <button
                            type="button"
                            onClick={() => removeImage(img.id)}
                            className="absolute -top-1 -right-1 bg-red-600 text-white rounded-full p-0.5 shadow hover:bg-red-700"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Price (ETB)" type="number" value={form.price} onChange={(v) => setForm({ ...form, price: v })} required />
                  <Field
                    label="Discount Price"
                    type="number"
                    value={form.discount_price}
                    onChange={(v) => setForm({ ...form, discount_price: v })}
                    placeholder="≤ price"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Stock" type="number" value={form.stock} onChange={(v) => setForm({ ...form, stock: v })} />
                  <Field
                    label="Reorder Level"
                    type="number"
                    value={form.reorder_level}
                    onChange={(v) => setForm({ ...form, reorder_level: v })}
                  />
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Description</span>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">መግለጫ (አማርኛ)</span>
                  <textarea
                    rows={2}
                    value={form.description_am}
                    onChange={(e) => setForm({ ...form, description_am: e.target.value })}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>

                <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800/50 p-2 rounded border border-gray-100 dark:border-gray-800">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                  />
                  <label htmlFor="isActive" className="text-xs font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
                    Product is Active
                  </label>
                </div>

                <div className="flex gap-2 pt-1">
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

              {/* ---------- VARIANTS (only when editing) ---------- */}
              {editing && (
                <section className="mt-6 border-t border-gray-200 dark:border-gray-800 pt-4">
                  <h3 className="text-sm font-semibold mb-2">Variants (color / size)</h3>

                  {editing.variants.length === 0 ? (
                    <p className="text-[11px] text-gray-500 mb-2">No variants yet.</p>
                  ) : (
                    <div className="space-y-1.5 mb-3">
                      {editing.variants.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center gap-1.5 border rounded p-1.5 bg-gray-50 dark:bg-gray-800/40"
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-gray-300 shrink-0"
                            style={{ backgroundColor: v.color_hex || "#ccc" }}
                            title={v.color}
                          />
                          <input
                            className="w-16 border rounded px-1 py-0.5 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                            value={v.color}
                            onChange={(e) => updateVariant(v, { color: e.target.value })}
                            placeholder="color"
                          />
                          <input
                            className="w-14 border rounded px-1 py-0.5 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                            value={v.size}
                            onChange={(e) => updateVariant(v, { size: e.target.value })}
                            placeholder="size"
                          />
                          <input
                            type="number"
                            className="w-14 border rounded px-1 py-0.5 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                            value={v.stock}
                            onChange={(e) => updateVariant(v, { stock: parseInt(e.target.value || "0", 10) })}
                            title="stock"
                          />
                          <button
                            onClick={() => deleteVariant(v)}
                            className="text-red-600 hover:bg-red-50 rounded p-1"
                            title="Delete variant"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      className="border rounded px-1.5 py-1 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                      placeholder="Color name"
                      value={variantDraft.color}
                      onChange={(e) => setVariantDraft({ ...variantDraft, color: e.target.value })}
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        className="w-7 h-7 border rounded cursor-pointer"
                        value={variantDraft.color_hex}
                        onChange={(e) => setVariantDraft({ ...variantDraft, color_hex: e.target.value })}
                      />
                      <input
                        className="flex-1 border rounded px-1.5 py-1 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                        placeholder="hex"
                        value={variantDraft.color_hex}
                        onChange={(e) => setVariantDraft({ ...variantDraft, color_hex: e.target.value })}
                      />
                    </div>
                    <input
                      className="border rounded px-1.5 py-1 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                      placeholder="Size (S, M, XL...)"
                      value={variantDraft.size}
                      onChange={(e) => setVariantDraft({ ...variantDraft, size: e.target.value })}
                    />
                    <input
                      className="border rounded px-1.5 py-1 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                      placeholder="SKU (optional)"
                      value={variantDraft.sku}
                      onChange={(e) => setVariantDraft({ ...variantDraft, sku: e.target.value })}
                    />
                    <input
                      type="number"
                      className="border rounded px-1.5 py-1 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                      placeholder="stock"
                      value={variantDraft.stock}
                      onChange={(e) => setVariantDraft({ ...variantDraft, stock: e.target.value })}
                    />
                    <input
                      type="number"
                      step="0.01"
                      className="border rounded px-1.5 py-1 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                      placeholder="Price override (optional)"
                      value={variantDraft.price_override}
                      onChange={(e) => setVariantDraft({ ...variantDraft, price_override: e.target.value })}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={variantBusy}
                    onClick={addVariant}
                    className="mt-2 w-full bg-emerald-600 text-white py-1.5 rounded text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {variantBusy ? "Adding…" : "+ Add variant"}
                  </button>
                </section>
              )}

              {/* ---------- MEDIA (only when editing) ---------- */}
              {editing && (
                <section className="mt-6 border-t border-gray-200 dark:border-gray-800 pt-4 pb-4">
                  <h3 className="text-sm font-semibold mb-2">Gallery media (overlay / video)</h3>

                  {editing.media && editing.media.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5 mb-3">
                      {editing.media.map((m) => (
                        <div key={m.id} className="relative group aspect-square">
                          {m.media_type === "video" ? (
                            <div className="w-full h-full bg-black rounded flex items-center justify-center text-white">
                              <Video size={18} />
                            </div>
                          ) : (
                            <img src={m.url} alt={m.alt_text} className="w-full h-full object-cover rounded border border-gray-200 dark:border-gray-700" />
                          )}
                          {m.is_overlay && (
                            <span className="absolute top-0.5 left-0.5 bg-purple-600 text-white text-[8px] px-1 rounded">
                              overlay
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteMedia(m)}
                            className="absolute -top-1.5 -right-1.5 bg-red-600 text-white text-[10px] w-5 h-5 flex items-center justify-center rounded-full shadow hover:bg-red-700"
                            title="Delete media"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <select
                      value={mediaType}
                      onChange={(e) => setMediaType(e.target.value as "image" | "video")}
                      className="w-full border rounded px-1.5 py-1 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                    >
                      <option value="image">Image</option>
                      <option value="video">Video</option>
                    </select>
                    <input
                      type="file"
                      accept={mediaType === "image" ? "image/*" : "video/*"}
                      onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                      className="w-full text-[11px] text-gray-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                    />

                    {mediaType === "image" && (
                      <>
                        <label className="flex items-center gap-1.5 text-[11px]">
                          <input
                            type="checkbox"
                            checked={mediaIsOverlay}
                            onChange={(e) => setMediaIsOverlay(e.target.checked)}
                          />
                          Use as small overlay (e.g. back view)
                        </label>
                        {mediaIsOverlay && (
                          <div className="grid grid-cols-3 gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="1"
                              className="border rounded px-1 py-0.5 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                              placeholder="x (0-1)"
                              value={mediaOverlayX}
                              onChange={(e) => setMediaOverlayX(e.target.value)}
                            />
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="1"
                              className="border rounded px-1 py-0.5 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                              placeholder="y (0-1)"
                              value={mediaOverlayY}
                              onChange={(e) => setMediaOverlayY(e.target.value)}
                            />
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="1"
                              className="border rounded px-1 py-0.5 text-[11px] dark:bg-gray-800 dark:border-gray-700"
                              placeholder="width"
                              value={mediaOverlayW}
                              onChange={(e) => setMediaOverlayW(e.target.value)}
                            />
                          </div>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      disabled={mediaBusy || !mediaFile}
                      onClick={uploadMedia}
                      className="w-full bg-purple-600 text-white py-1.5 rounded text-xs font-medium hover:bg-purple-700 disabled:opacity-50"
                    >
                      {mediaBusy ? "Uploading…" : `Upload ${mediaType}`}
                    </button>
                  </div>
                </section>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );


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
      <span className="text-xs font-medium text-gray-600 dark:text-gray-400">{label}</span>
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
}
