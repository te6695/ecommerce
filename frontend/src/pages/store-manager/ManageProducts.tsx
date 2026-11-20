import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../../api/axios";
import { Plus, Search, X, Trash2, Video, Edit3, Image as ImageIcon, Star } from "lucide-react";

// ============================================================
// INLINE NUMBER COMPONENT (Fixes the typing lag)
// ============================================================
function InlineNumber({ 
  value, 
  onCommit, 
  className, 
  min = 0 
}: { 
  value: number; 
  onCommit: (v: number) => void; 
  className?: string; 
  min?: number 
}) {
  const [localVal, setLocalVal] = useState(value.toString());

  // Keep local state synced if external value changes
  useEffect(() => {
    setLocalVal(value.toString());
  }, [value]);

  // Debounce the API call
  useEffect(() => {
    const handler = setTimeout(() => {
      const num = parseInt(localVal, 10);
      if (!isNaN(num) && num >= min && num !== value) {
        onCommit(num);
      }
    }, 600); // Wait 600ms after user stops typing

    return () => clearTimeout(handler);
  }, [localVal, min, value, onCommit]);

  return (
    <input
      type="number"
      min={min}
      value={localVal}
      onChange={(e) => setLocalVal(e.target.value)}
      className={className}
    />
  );
}

// ============================================================
// TYPES
// ============================================================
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
};

type ProductImage = {
  id: string;
  image: string;
  url: string;
  alt_text: string;
  is_primary: boolean;
  order: number;
  color: string;
  size: string;
  sku: string;
  stock: number;
  reorder_level: number;
  is_low: boolean;
  availability: "in" | "low" | "out";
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
  images: ProductImage[];
  media: MediaItem[];
  category?: string | null;
  name_am?: string;
  description_am?: string;
};

const SIZE_OPTIONS = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "One Size"];

function Field({
  label, value, onChange, type = "text", required = false, placeholder,
}: {
  label: string; value: string; onChange: (v: string) => void;
  type?: string; required?: boolean; placeholder?: string;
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

export default function ManageProducts() {
  const [params, setParams] = useSearchParams();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [totalCount, setTotalCount] = useState(0);

  const page = parseInt(params.get("page") || "1", 10);
  const categoryFilter = params.get("category") || "";
  const searchFilter = params.get("search") || "";
  const sizeFilter = params.get("size") || "";
  const pageSize = 20;

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProductDetail | null>(null);

  const [form, setForm] = useState({
    name: "", name_am: "", description: "", description_am: "",
    price: "", discount_price: "", brand: "", tags: "",
    category: "", is_active: true,
  });
  const [saving, setSaving] = useState(false);

  const [imgDraft, setImgDraft] = useState({
    file: null as File | null,
    color: "", 
    size: "M",
    sku: "", 
    stock: "0", 
    reorder_level: "5",
    is_primary: false,
  });
  const [imgBusy, setImgBusy] = useState(false);
  const [pendingImages, setPendingImages] = useState<any[]>([]);

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [mediaIsOverlay, setMediaIsOverlay] = useState(false);
  const [mediaOverlayX, setMediaOverlayX] = useState("0.82");
  const [mediaOverlayY, setMediaOverlayY] = useState("0.08");
  const [mediaOverlayW, setMediaOverlayW] = useState("0.16");
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaImageId, setMediaImageId] = useState<string>("");

  const load = async () => {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get("/store/products/", {
          params: { page, page_size: pageSize, category: categoryFilter, search: searchFilter, size: sizeFilter },
          headers: { "Accept-Language": "en" },
        }),
        api.get("/store/categories/", { headers: { "Accept-Language": "en" } }),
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, categoryFilter, searchFilter, sizeFilter]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "page") next.set("page", "1");
    setParams(next);
  };

  const resetForm = () => {
    setEditing(null);
    setForm({
      name: "", name_am: "", description: "", description_am: "",
      price: "", discount_price: "", brand: "", tags: "",
      category: "", is_active: true,
    });
    setPendingImages([]);
    setImgDraft({
      file: null, color: "", size: "M", sku: "", stock: "0", reorder_level: "5", is_primary: false,
    });
    setMediaFile(null);
    setMediaType("image");
    setMediaIsOverlay(false);
    setShowForm(false);
    setErr("");
  };

  const startEdit = async (p: Product) => {
    try {
      setErr("");
      const { data } = await api.get(`/store/products/${p.slug}/`, {
        headers: { "Accept-Language": "en" },
      });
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
        is_active: data.is_active ?? true,
      });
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
      if (isNaN(price) || isNaN(discount)) { setErr("Price and Discount must be valid numbers."); return; }
      if (discount > price) { setErr("Discount price cannot be greater than the regular price."); return; }
      if (discount < 0) { setErr("Discount price cannot be negative."); return; }
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", form.name);
      fd.append("name_am", form.name_am);
      fd.append("description", form.description);
      fd.append("description_am", form.description_am);
      fd.append("price", form.price);
      if (form.discount_price) fd.append("discount_price", form.discount_price);
      fd.append("brand", form.brand);
      fd.append("tags", form.tags);
      if (form.category) fd.append("category", form.category);
      fd.append("is_active", form.is_active ? "1" : "0");

      let saved: ProductDetail;
      if (editing) {
        const { data } = await api.patch(`/store/products/manage/${editing.id}/`, fd, { headers: { "Content-Type": "multipart/form-data" } });
        saved = data;
      } else {
        const { data } = await api.post("/store/products/create/", fd, { headers: { "Content-Type": "multipart/form-data" } });
        saved = data;
      }

      if (!editing && pendingImages.length > 0) {
        for (const entry of pendingImages) {
          const ifd = new FormData();
          ifd.append("image", entry.file);
          ifd.append("color", entry.color || "");
          ifd.append("size", entry.size || "");
          ifd.append("sku", entry.sku || "");
          ifd.append("stock", entry.stock || "0");
          ifd.append("reorder_level", entry.reorder_level || "5");
          ifd.append("is_primary", entry.is_primary ? "true" : "false");
          await api.post(`/store/products/manage/${saved.id}/images/`, ifd, { headers: { "Content-Type": "multipart/form-data" } });
        }
        setPendingImages([]);
      }

      const { data: fresh } = await api.get(`/store/products/${saved.slug}/`, {
        headers: { "Accept-Language": "en" },
      });
      setEditing(fresh);
      setShowForm(true);
      load();
    } catch (e: any) {
      const d = e.response?.data;
      setErr(d?.detail || d?.name?.[0] || d?.price?.[0] || JSON.stringify(d) || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Product) => {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    try { await api.delete(`/store/products/manage/${p.id}/`); load(); } 
    catch { setErr("Could not delete product."); }
  };

  const addImageRow = async () => {
    if (!imgDraft.file) { setErr("Choose an image file."); return; }

    if (!editing) {
      setPendingImages([...pendingImages, { ...imgDraft }]);
      setImgDraft({ file: null, color: "", size: "M", sku: "", stock: "0", reorder_level: "5", is_primary: false });
      return;
    }

    setImgBusy(true); setErr("");
    try {
      const fd = new FormData();
      fd.append("image", imgDraft.file);
      fd.append("color", imgDraft.color || "");
      fd.append("size", imgDraft.size || "");
      fd.append("sku", imgDraft.sku || "");
      fd.append("stock", imgDraft.stock || "0");
      fd.append("reorder_level", imgDraft.reorder_level || "5");
      fd.append("is_primary", imgDraft.is_primary ? "true" : "false");

      await api.post(`/store/products/manage/${editing.id}/images/`, fd, { headers: { "Content-Type": "multipart/form-data" } });

      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
      setImgDraft({ file: null, color: "", size: "M", sku: "", stock: "0", reorder_level: "5", is_primary: false });
    } catch (e: any) {
      const d = e?.response?.data;
      const msg = (typeof d === "string" && d) || JSON.stringify(d) || "Could not add image.";
      setErr(msg);
    } finally {
      setImgBusy(false);
    }
  };

  const patchImage = async (imgId: string, patch: Partial<ProductImage>) => {
    if (!editing) return;
    try {
      await api.patch(`/store/products/manage/${editing.id}/images/${imgId}/`, patch, { headers: { "Content-Type": "application/json" } });
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
    } catch (e: any) { setErr(e?.response?.data?.error || "Update failed."); }
  };

  const deleteImage = async (imgId: string) => {
    if (!editing) return;
    if (!confirm("Delete this image?")) return;
    try {
      await api.delete(`/store/products/manage/${editing.id}/images/${imgId}/`);
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
    } catch (e: any) { setErr(e?.response?.data?.error || "Delete failed."); }
  };

  const removePendingImage = (index: number) => {
    setPendingImages(pendingImages.filter((_, i) => i !== index));
  };

  const uploadMedia = async () => {
    if (!mediaFile || !editing) {
      if (!editing) setErr("Save the product first.");
      return;
    }
    setMediaBusy(true); setErr("");
    try {
      const fd = new FormData();
      fd.append("file", mediaFile);
      fd.append("media_type", mediaType);
      fd.append("is_overlay", mediaIsOverlay ? "true" : "false");
      if (mediaIsOverlay && mediaImageId) {
        fd.append("image", mediaImageId);
      }
      if (mediaType === "image" && mediaIsOverlay) {
        fd.append("overlay_x", mediaOverlayX);
        fd.append("overlay_y", mediaOverlayY);
        fd.append("overlay_width", mediaOverlayW);
      }
      
      await api.post(`/store/products/manage/${editing.id}/media/`, fd, { headers: { "Content-Type": "multipart/form-data" } });
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
      setMediaFile(null); setMediaIsOverlay(false);
    } catch (e: any) {
      const d = e?.response?.data;
      const msg = (typeof d === "string" && d) || d?.file?.[0] || d?.detail || d?.error || JSON.stringify(d) || "Could not upload media.";
      setErr(`Upload failed: ${msg}`);
    } finally { setMediaBusy(false); }
  };

  const deleteMedia = async (m: MediaItem) => {
    if (!editing) return;
    if (!confirm("Delete this media file?")) return;
    try {
      await api.delete(`/store/products/manage/${editing.id}/media/${m.id}/`);
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
    } catch (e: any) { setErr(e?.response?.data?.detail || "Could not delete media."); }
  };

  return (
    <div className="p-3 md:p-4 w-full flex flex-col h-[calc(100vh-64px)] relative">
      <div className="pb-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h4 className="text-lg font-bold">Products</h4>
              <span className="text-[10px] text-gray-500 bg-gray-200 dark:bg-gray-800 px-1.5 py-0.5 rounded-full">{totalCount}</span>
            </div>
            <button onClick={() => { resetForm(); setShowForm(true); }} className="flex items-center gap-1 bg-blue-600 text-white px-2.5 py-1 rounded text-xs hover:bg-blue-700">
              <Plus size={14} /> Create
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="absolute left-2 top-1.5 text-gray-400" size={14} />
              <input type="text" placeholder="Search..." value={searchFilter} onChange={(e) => updateParam("search", e.target.value)} className="w-full pl-7 pr-2 py-1 border rounded text-xs bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 outline-none" />
            </div>
            <select value={sizeFilter} onChange={(e) => updateParam("size", e.target.value)} className="border rounded px-2 py-1 text-xs bg-white dark:bg-gray-800 dark:border-gray-700">
              <option value="">All sizes</option>
              {SIZE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={categoryFilter} onChange={(e) => updateParam("category", e.target.value)} className="border rounded px-2 py-1 text-xs bg-white dark:bg-gray-800 dark:border-gray-700">
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden mt-3">
        <div className="flex flex-col h-full overflow-hidden">
          {loading ? <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">Loading…</div> : (
            <div className="flex-1 overflow-auto border border-gray-200 dark:border-gray-800 rounded-lg bg-white dark:bg-gray-900">
              <table className="w-full text-xs relative">
                <thead className="bg-gray-50 dark:bg-gray-800 text-[10px] uppercase text-gray-500 sticky top-0 z-10 shadow-sm">
                  <tr>
                    <th className="text-left p-2 font-medium">Product</th>
                    <th className="text-right p-2 font-medium">Price</th>
                    <th className="text-right p-2 font-medium">Stock</th>
                    <th className="text-right p-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      <td className="p-2">
                        <div className="flex items-center gap-2">
                          {p.primary_image ? <img src={p.primary_image} className="w-8 h-8 object-cover rounded border" /> : <div className="w-8 h-8 bg-gray-100 rounded border flex items-center justify-center"><ImageIcon size={12} className="text-gray-400" /></div>}
                          <span className="font-medium truncate">{p.name}</span>
                        </div>
                      </td>
                      <td className="p-2 text-right">{p.discount_price || p.price}</td>
                      <td className="p-2 text-right">{p.stock}</td>
                      <td className="p-2 text-right whitespace-nowrap">
                        <button onClick={() => startEdit(p)} className="text-blue-600 mr-2">Edit</button>
                        <button onClick={() => remove(p)} className="text-red-600">Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <aside className="bg-white dark:bg-gray-900 rounded-lg shadow-xl flex flex-col w-full max-w-3xl max-h-[92vh] overflow-hidden border border-gray-200 dark:border-gray-700">
            <div className="flex justify-between items-center px-4 py-3 border-b bg-gray-50 dark:bg-gray-800/50">
              <h2 className="font-semibold text-sm">{editing ? `Edit: ${editing.name}` : "New Product"}</h2>
              <button onClick={resetForm} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"><X size={18} /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {err && <p className="text-red-600 text-xs mb-3 bg-red-50 p-2 rounded">{err}</p>}

              <form onSubmit={submit} className="space-y-3">
                <Field label="Product Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} required />
                <Field label="ስም (አማርኛ)" value={form.name_am} onChange={(v) => setForm({ ...form, name_am: v })} />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Price (ETB)" type="number" value={form.price} onChange={(v) => setForm({ ...form, price: v })} required />
                  <Field label="Discount Price" type="number" value={form.discount_price} onChange={(v) => setForm({ ...form, discount_price: v })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Brand" value={form.brand} onChange={(v) => setForm({ ...form, brand: v })} />
                  <Field label="Tags" value={form.tags} onChange={(v) => setForm({ ...form, tags: v })} />
                </div>
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Category</span>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none">
                    <option value="">— Uncategorized —</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Description</span>
                  <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">መግለጫ (አማርኛ)</span>
                  <textarea rows={2} value={form.description_am} onChange={(e) => setForm({ ...form, description_am: e.target.value })} className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none" />
                </label>

                <div className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                  <span>Product is active (visible to customers)</span>
                </div>

                <button disabled={saving} className="w-full bg-blue-600 text-white py-1.5 rounded text-sm hover:bg-blue-700 disabled:opacity-50">
                  {saving ? "Saving…" : editing ? "Save Product Fields" : "Create Product"}
                </button>
              </form>

              <section className="mt-6 border-t border-gray-200 dark:border-gray-800 pt-4">
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-1">
                  <Edit3 size={14} />
                  Color Images &amp; Stock
                </h3>

                {editing && editing.images.length > 0 && (
                  <div className="space-y-1.5 mb-3">
                    {editing.images.map((img) => (
                      <div key={img.id} className="flex flex-wrap items-center gap-2 border rounded p-2 bg-gray-50 dark:bg-gray-800/40">
                        <img src={img.url} className="w-10 h-10 object-cover rounded border" />
                        
                        <input
                          className="w-24 border rounded px-2 text-[11px] bg-white dark:bg-gray-800"
                          placeholder="Color name"
                          value={img.color}
                          onChange={(e) => patchImage(img.id, { color: e.target.value })}
                        />
                        <select
                          className="w-16 border rounded text-[11px] bg-white dark:bg-gray-800"
                          value={img.size}
                          onChange={(e) => patchImage(img.id, { size: e.target.value })}
                        >
                          <option value="">Size</option>
                          {SIZE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                        
                        <div className="flex items-center gap-1 text-[10px]">
                          <span>Stock:</span>
                          {/* REPLACED INPUT WITH InlineNumber */}
                          <InlineNumber 
                            value={img.stock} 
                            onCommit={(v) => patchImage(img.id, { stock: v })} 
                            className="w-14 border rounded px-1 text-[11px] bg-white dark:bg-gray-800" 
                          />
                        </div>
                        
                        <div className="flex items-center gap-1 text-[10px]">
                          <span>Reorder:</span>
                          {/* REPLACED INPUT WITH InlineNumber */}
                          <InlineNumber 
                            value={img.reorder_level} 
                            onCommit={(v) => patchImage(img.id, { reorder_level: v })} 
                            className="w-14 border rounded px-1 text-[11px] bg-white dark:bg-gray-800" 
                          />
                        </div>

                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          img.availability === "out" ? "bg-red-100 text-red-700" :
                          img.availability === "low" ? "bg-yellow-100 text-yellow-700" :
                          "bg-green-100 text-green-700"
                        }`}>
                          {img.availability}
                        </span>

                        <div className="ml-auto flex items-center gap-2">
                          <label className="flex items-center gap-0.5 text-[10px]" title="Set as Primary">
                            <Star size={11} className={img.is_primary ? "fill-yellow-500 text-yellow-500" : "text-gray-400"} />
                            <input type="checkbox" className="hidden" checked={img.is_primary} onChange={(e) => patchImage(img.id, { is_primary: e.target.checked })} />
                          </label>
                          <button type="button" onClick={() => deleteImage(img.id)} className="text-red-600">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!editing && pendingImages.length > 0 && (
                  <div className="space-y-1.5 mb-3">
                    {pendingImages.map((v, i) => (
                      <div key={i} className="flex items-center gap-2 border rounded p-2 bg-emerald-50 dark:bg-emerald-900/20">
                        <div className="w-8 h-8 bg-gray-200 dark:bg-gray-700 rounded border flex items-center justify-center text-[10px]">IMG</div>
                        <span className="text-[11px] w-20 truncate">{v.color || "(no color)"}</span>
                        <span className="text-[11px] w-8">{v.size}</span>
                        <span className="text-[11px] w-14 text-right">Stock: {v.stock}</span>
                        <button type="button" onClick={() => removePendingImage(i)} className="text-red-600 ml-auto"><Trash2 size={12} /></button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 bg-gray-50 dark:bg-gray-800/30 p-3 rounded border dark:border-gray-800">
                  <div className="col-span-2 text-xs font-medium mb-1">Add a new color image</div>
                  
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setImgDraft({ ...imgDraft, file: e.target.files?.[0] || null })}
                    className="col-span-2 text-[11px]"
                  />
                  
                  <input
                    className="border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800"
                    placeholder="Color name (e.g. Black, Red)"
                    value={imgDraft.color}
                    onChange={(e) => setImgDraft({ ...imgDraft, color: e.target.value })}
                  />
                  
                  <select
                    className="border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800"
                    value={imgDraft.size}
                    onChange={(e) => setImgDraft({ ...imgDraft, size: e.target.value })}
                  >
                    <option value="">Select Size</option>
                    {SIZE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>

                  <div className="flex gap-2">
                     <input
                      type="number"
                      className="w-full border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800"
                      placeholder="Stock"
                      value={imgDraft.stock}
                      onChange={(e) => setImgDraft({ ...imgDraft, stock: e.target.value })}
                    />
                     <input
                      type="number"
                      className="w-full border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800"
                      placeholder="Reorder level"
                      value={imgDraft.reorder_level}
                      onChange={(e) => setImgDraft({ ...imgDraft, reorder_level: e.target.value })}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={imgBusy || !imgDraft.file}
                    onClick={addImageRow}
                    className="bg-emerald-600 text-white rounded text-[11px] py-1.5 hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {imgBusy ? "Uploading…" : "+ Upload Image"}
                  </button>
                </div>
              </section>

              {editing && (
                <section className="mt-6 border-t border-gray-200 dark:border-gray-800 pt-4 pb-4">
                  <h3 className="text-sm font-semibold mb-2 flex items-center gap-1">
                    <Video size={14} />
                    Gallery Media (overlay / video)
                  </h3>

                  {editing.media && editing.media.length > 0 && (
                    <div className="grid grid-cols-4 gap-1.5 mb-3">
                      {editing.media.map((m) => (
                        <div key={m.id} className="relative group aspect-square border rounded bg-white dark:bg-gray-800 flex items-center justify-center">
                          {m.media_type === "video" ? <Video size={16} /> : <img src={m.url} className="w-full h-full object-cover" />}
                          {m.is_overlay && <span className="absolute top-0.5 left-0.5 bg-purple-600 text-white text-[8px] px-1 rounded">Overlay</span>}
                          <button type="button" onClick={() => deleteMedia(m)} className="absolute -top-1.5 -right-1.5 bg-red-600 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px]">✕</button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <select value={mediaType} onChange={(e) => setMediaType(e.target.value as "image" | "video")} className="w-full border rounded px-1.5 py-1 text-[11px] bg-white dark:bg-gray-800">
                      <option value="image">Image</option>
                      <option value="video">Video</option>
                    </select>
                    <input type="file" accept={mediaType === "image" ? "image/*" : "video/*"} onChange={(e) => setMediaFile(e.target.files?.[0] || null)} className="w-full text-[11px] text-gray-500" />

                    {mediaType === "image" && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <input type="checkbox" checked={mediaIsOverlay} onChange={(e) => setMediaIsOverlay(e.target.checked)} />
                        <span>Is Overlay (e.g. back view)</span>
                      </div>
                    )}
                    {mediaIsOverlay && mediaType === "image" && (
                      <>
                        <label className="block text-[11px] mt-2">
                          <span className="text-gray-500">Attach overlay to specific color:</span>
                          <select 
                            value={mediaImageId} 
                            onChange={(e) => setMediaImageId(e.target.value)}
                            className="w-full border rounded px-1.5 py-1 mt-1 bg-white dark:bg-gray-800"
                          >
                            <option value="">-- All Colors (Global) --</option>
                            {editing?.images.map(img => (
                              <option key={img.id} value={img.id}>
                                {img.color || "Unnamed Color"} (Stock: {img.stock})
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}

                    <button type="button" disabled={mediaBusy || !mediaFile} onClick={uploadMedia} className="w-full bg-purple-600 text-white py-1.5 rounded text-xs font-medium hover:bg-purple-700 disabled:opacity-50">
                      {mediaBusy ? "Uploading…" : `Upload ${mediaType}`}
                    </button>
                  </div>
                </section>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}