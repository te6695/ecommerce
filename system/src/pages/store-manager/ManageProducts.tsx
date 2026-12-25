import { useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import api from "../../api/axios";
import {
  Plus, Search, X, Trash2, Video, Image as ImageIcon, Star, Percent,
  Megaphone, CheckCircle2, XCircle, Upload, FileImage, Film
} from "lucide-react";

// ============================================================
// HELPERS
// ============================================================
const formatDate = (dateStr: string) => {
  if (!dateStr) return dateStr;
  try {
    return new Date(dateStr).toISOString();
  } catch {
    return dateStr;
  }
};

const getCurrentDateTimeLocal = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
};

const formatForInput = (isoString: string | null | undefined) => {
  if (!isoString) return "";
  try {
    return new Date(isoString).toISOString().slice(0, 16);
  } catch {
    return "";
  }
};

// ============================================================
// TOAST
// ============================================================
type Toast = { type: "success" | "error"; text: string };

function ToastStack({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (i: number) => void }) {
  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-xs">
      {toasts.map((t, i) => (
        <div
          key={i}
          className={`flex items-start gap-2 text-xs p-2.5 rounded-lg shadow-lg border ${
            t.type === "success"
              ? "bg-green-50 text-green-800 border-green-200 dark:bg-green-900/90 dark:text-green-100 dark:border-green-700"
              : "bg-red-50 text-red-800 border-red-200 dark:bg-red-900/90 dark:text-red-100 dark:border-red-700"
          }`}
        >
          {t.type === "success" ? <CheckCircle2 size={14} className="shrink-0 mt-0.5" /> : <XCircle size={14} className="shrink-0 mt-0.5" />}
          <span className="flex-1 break-words">{t.text}</span>
          <button onClick={() => onDismiss(i)} className="text-gray-400 hover:text-gray-600 shrink-0">
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ============================================================
// INLINE NUMBER COMPONENT (silent — no toast on commit)
// ============================================================
function InlineNumber({
  value, onCommit, className, min = 0, placeholder,
}: {
  value: number; onCommit: (v: number) => void; className?: string; min?: number; placeholder?: string;
}) {
  const [localVal, setLocalVal] = useState(value?.toString() || "");

  useEffect(() => {
    setLocalVal(value?.toString() || "");
  }, [value]);

  useEffect(() => {
    const handler = setTimeout(() => {
      if (localVal === "") {
        onCommit(0);
        return;
      }
      const num = parseInt(localVal, 10);
      if (!isNaN(num) && num >= min && num !== value) onCommit(num);
    }, 600);
    return () => clearTimeout(handler);
  }, [localVal, min, value, onCommit]);

  return (
    <input
      type="number"
      min={min}
      value={localVal}
      placeholder={placeholder || "0"}
      onChange={(e) => setLocalVal(e.target.value)}
      className={className}
    />
  );
}

// ============================================================
// STYLED FILE PICKER (visible button)
// ============================================================
function FilePicker({
  file, onChange, accept, label, icon,
}: {
  file: File | null;
  onChange: (f: File | null) => void;
  accept: string;
  label: string;
  icon?: React.ReactNode;
}) {
  const inputId = `file-${label.replace(/\s+/g, "-")}-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor={inputId}
        className="inline-flex items-center gap-1.5 cursor-pointer bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-[11px] font-medium px-2.5 py-1.5 rounded transition"
      >
        {icon || <Upload size={12} />}
        {label}
      </label>
      <input
        id={inputId}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
      <span className="text-[10px] text-gray-500 truncate max-w-[140px]" title={file?.name}>
        {file ? file.name : "No file chosen"}
      </span>
      {file && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-gray-400 hover:text-red-600"
          title="Clear"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

// ============================================================
// TYPES
// ============================================================
type Category = { id: string; name: string; slug: string };

type Product = {
  id: string; name: string; slug: string; description: string;
  price: string; discount_price: string | null; brand: string; tags: string;
  category_slug: string | null; primary_image: string | null;
  stock: number; is_active: boolean;
  source: "manual" | "supplier";
};

type ProductImage = {
  id: string; image: string; url: string; alt_text: string;
  is_primary: boolean; order: number; color: string; size: string; sku: string;
  stock: number; reorder_level: number; is_low: boolean;
  availability: "in" | "low" | "out";
};

type MediaItem = {
  id: string; media_type: "image" | "video"; url: string; alt_text: string;
  is_overlay: boolean; overlay_x: number; overlay_y: number;
  overlay_width: number; is_primary: boolean; order: number;
};

type ProductDetail = Product & {
  images: ProductImage[]; media: MediaItem[];
  category?: string | null; name_am?: string; description_am?: string;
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
        type={type} value={value} required={required} placeholder={placeholder}
        step={type === "number" ? "0.01" : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
      />
    </label>
  );
}

// ============================================================
// TIME DISCOUNT EDITOR
// ============================================================
function TimeDiscountEditor({
  productId, onNotify,
}: {
  productId: string;
  onNotify: (t: Toast) => void;
}) {
  const [discounts, setDiscounts] = useState<any[]>([]);
  const [percent, setPercent] = useState("");
  const [startsAt, setStartsAt] = useState(getCurrentDateTimeLocal());
  const [endsAt, setEndsAt] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.get("/store/discounts/", { params: { product: productId } })
      .then(({ data }) => setDiscounts(data))
      .catch(() => {});

  useEffect(() => { load(); }, [productId]);

  const handleSave = async () => {
    setBusy(true);
    try {
      const payload = {
        product: productId,
        percent_off: percent || "0",
        starts_at: formatDate(startsAt),
        ends_at: formatDate(endsAt),
      };
      if (editingId) {
        await api.patch(`/store/discounts/${editingId}/`, payload);
        onNotify({ type: "success", text: "Discount updated successfully." });
      } else {
        await api.post("/store/discounts/", payload);
        onNotify({ type: "success", text: "Discount added successfully." });
      }
      cancelEdit();
      load();
    } catch (e: any) {
      const errorMsg =
        e.response?.data?.error ||
        e.response?.data?.detail ||
        e.response?.data?.non_field_errors?.[0] ||
        "Failed to save discount.";
      onNotify({ type: "error", text: errorMsg });
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (d: any) => {
    setEditingId(d.id);
    setPercent(d.percent_off);
    setStartsAt(formatForInput(d.starts_at));
    setEndsAt(formatForInput(d.ends_at));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setPercent("");
    setStartsAt(getCurrentDateTimeLocal());
    setEndsAt("");
  };

  const remove = async (id: string) => {
    if (!confirm("Remove this discount window?")) return;
    try {
      await api.delete(`/store/discounts/${id}/`);
      load();
      onNotify({ type: "success", text: "Discount deleted." });
    } catch (e: any) {
      onNotify({ type: "error", text: e.response?.data?.error || "Could not delete discount." });
    }
  };

  return (
    <div className="space-y-2">
      {discounts.map((d) => (
        <div key={d.id} className="flex items-center justify-between gap-2 border rounded p-2 text-[11px] bg-gray-50 dark:bg-gray-800/40">
          <div className="min-w-0">
            <div className="font-medium text-gray-900 dark:text-white">
              {Number(d.percent_off)}% off
              {d.is_live && <span className="ml-2 text-green-600 font-semibold animate-pulse">● live</span>}
            </div>
            <div className="text-gray-500 truncate">
              {new Date(d.starts_at).toLocaleString()} → {new Date(d.ends_at).toLocaleString()}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => startEdit(d)} className="text-blue-600 hover:underline">Edit</button>
            <button type="button" onClick={() => remove(d.id)} className="text-red-600"><Trash2 size={12} /></button>
          </div>
        </div>
      ))}

      <div className="grid grid-cols-3 gap-2 mt-2">
        <input
          type="number" min={1} max={90} placeholder="% off" value={percent}
          onChange={(e) => setPercent(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800"
        />
        <input
          type="datetime-local" value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800"
        />
        <input
          type="datetime-local" value={endsAt}
          onChange={(e) => setEndsAt(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800"
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button" onClick={handleSave}
          disabled={busy || !percent || !startsAt || !endsAt}
          className="flex-1 bg-emerald-600 text-white text-[11px] rounded py-1.5 px-3 hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy ? "Saving…" : editingId ? "Update Discount" : "+ Add discount window"}
        </button>
        {editingId && (
          <button type="button" onClick={cancelEdit} className="bg-gray-200 text-gray-700 text-[11px] rounded py-1.5 px-3">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================
// ADVERTISEMENT EDITOR
// ============================================================
function AdvertisementEditor({
  productId, onNotify,
}: {
  productId: string;
  onNotify: (t: Toast) => void;
}) {
  const [ads, setAds] = useState<any[]>([]);
  const [availableDiscounts, setAvailableDiscounts] = useState<any[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [placement, setPlacement] = useState("home_featured");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [priority, setPriority] = useState("0");
  const [startsAt, setStartsAt] = useState(getCurrentDateTimeLocal());
  const [endsAt, setEndsAt] = useState("");
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [discountId, setDiscountId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [adsRes, discRes] = await Promise.all([
        api.get("/store/ads/"),
        api.get("/store/discounts/", { params: { product: productId } }),
      ]);
      setAds(adsRes.data.filter((a: any) => a.product === productId));
      setAvailableDiscounts(discRes.data);
    } catch (e) {
      console.error("Failed to load ads or discounts", e);
    }
  };

  useEffect(() => { load(); }, [productId]);

  const handleSave = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("product", productId);
      fd.append("placement", placement);
      fd.append("title", title);
      fd.append("subtitle", subtitle);
      fd.append("priority", priority);
      fd.append("starts_at", formatDate(startsAt));
      fd.append("ends_at", formatDate(endsAt));
      fd.append("is_active", "true");
      fd.append("discount", discountId || "");
      if (bannerFile) fd.append("banner_image", bannerFile);

      if (editingId) {
        await api.patch(`/store/ads/${editingId}/`, fd, { headers: { "Content-Type": "multipart/form-data" } });
        onNotify({ type: "success", text: "Advertisement updated successfully." });
      } else {
        await api.post("/store/ads/", fd, { headers: { "Content-Type": "multipart/form-data" } });
        onNotify({ type: "success", text: "Advertisement created successfully." });
      }

      cancelEdit();
      load();
    } catch (e: any) {
      const errorMsg =
        e.response?.data?.error ||
        e.response?.data?.detail ||
        e.response?.data?.discount?.[0] ||
        "Failed to save advertisement.";
      onNotify({ type: "error", text: errorMsg });
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (a: any) => {
    setEditingId(a.id);
    setPlacement(a.placement);
    setTitle(a.title || "");
    setSubtitle(a.subtitle || "");
    setPriority(a.priority?.toString() || "0");
    setStartsAt(formatForInput(a.starts_at));
    setEndsAt(formatForInput(a.ends_at));
    setDiscountId(a.discount ? String(a.discount) : "");
    setBannerFile(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setTitle("");
    setSubtitle("");
    setStartsAt(getCurrentDateTimeLocal());
    setEndsAt("");
    setBannerFile(null);
    setDiscountId("");
    setPriority("0");
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this ad?")) return;
    try {
      await api.delete(`/store/ads/${id}/`);
      load();
      onNotify({ type: "success", text: "Advertisement deleted." });
    } catch (e: any) {
      onNotify({ type: "error", text: e.response?.data?.error || "Could not delete advertisement." });
    }
  };

  return (
    <div className="space-y-2">
      {ads.map((a) => (
        <div key={a.id} className="flex items-center justify-between gap-2 border rounded p-2 text-[11px] bg-gray-50 dark:bg-gray-800/40">
          <div className="min-w-0">
            <div className="font-medium text-gray-900 dark:text-white">
              {a.placement} {a.is_live && <span className="ml-1 text-green-600">● live</span>}
              {a.discount_percent ? (
                <span className="ml-2 text-red-600 font-bold bg-red-100 px-1 rounded">-{a.discount_percent}%</span>
              ) : (
                <span className="ml-2 text-gray-400 italic">(No discount)</span>
              )}
            </div>
            <div className="text-gray-500 truncate">
              {a.title || a.product_name} — {new Date(a.starts_at).toLocaleDateString()} → {new Date(a.ends_at).toLocaleDateString()}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => startEdit(a)} className="text-blue-600 hover:underline">Edit</button>
            <button type="button" onClick={() => remove(a.id)} className="text-red-600"><Trash2 size={12} /></button>
          </div>
        </div>
      ))}

      <div className="grid grid-cols-2 gap-2 mt-2">
        <select
          value={placement} onChange={(e) => setPlacement(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800 col-span-2"
        >
          <option value="home_featured">Home Featured Row</option>
          <option value="home_banner">Home Banner</option>
        </select>

        <input
          placeholder="Ad title (optional)" value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800 col-span-2"
        />
        <input
          placeholder="Subtitle (optional)" value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800 col-span-2"
        />

        <select
          value={discountId} onChange={(e) => setDiscountId(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800 col-span-2"
        >
          <option value="">-- No specific discount --</option>
          {availableDiscounts.map((d) => (
            <option key={d.id} value={d.id}>
              {Number(d.percent_off)}% off ({new Date(d.starts_at).toLocaleDateString()} - {new Date(d.ends_at).toLocaleDateString()})
            </option>
          ))}
        </select>

        <input
          type="number" placeholder="Priority" value={priority}
          onChange={(e) => setPriority(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800 col-span-2"
        />
        <input
          type="datetime-local" value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800"
        />
        <input
          type="datetime-local" value={endsAt}
          onChange={(e) => setEndsAt(e.target.value)}
          className="border rounded px-2 py-1 text-[11px] bg-white dark:bg-gray-800"
        />

        <div className="col-span-2">
          <FilePicker
            file={bannerFile}
            onChange={setBannerFile}
            accept="image/*"
            label="Choose banner image"
            icon={<FileImage size={12} />}
          />
        </div>
      </div>

      <div className="flex gap-2 mt-1">
        <button
          type="button" onClick={handleSave} disabled={busy || !startsAt || !endsAt}
          className="flex-1 bg-indigo-600 text-white text-[11px] rounded py-1.5 px-3 hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy ? "Saving…" : editingId ? "Update Advertisement" : "+ Create advertisement"}
        </button>
        {editingId && (
          <button type="button" onClick={cancelEdit} className="bg-gray-200 text-gray-700 text-[11px] rounded py-1.5 px-3">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export default function ManageProducts() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [totalCount, setTotalCount] = useState(0);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const notify = useCallback((t: Toast) => {
    setToasts((prev) => [...prev, t]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item !== t));
    }, 4500);
  }, []);
  const dismissToast = (i: number) => setToasts((prev) => prev.filter((_, idx) => idx !== i));

  const page = parseInt(params.get("page") || "1", 10);
  const categoryFilter = params.get("category") || "";
  const searchFilter = params.get("search") || "";
  const sizeFilter = params.get("size") || "";
  const sourceFilter = params.get("source") || "";
  const pageSize = 20;

  // Deep-link params from AI Inventory page
  const editParam = params.get("edit");
  const applyStockParam = params.get("applyStock");
  const deepLinkHandled = useRef(false);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProductDetail | null>(null);

  const [form, setForm] = useState({
    name: "", name_am: "", description: "", description_am: "",
    price: "", discount_price: "", brand: "", tags: "",
    category: "", is_active: true,
  });
  const [saving, setSaving] = useState(false);

  const [imgDraft, setImgDraft] = useState({
    file: null as File | null, color: "", size: "M", sku: "",
    stock: "", reorder_level: "", is_primary: false,
  });
  const [imgBusy, setImgBusy] = useState(false);
  const [pendingImages, setPendingImages] = useState<any[]>([]);

  const [imgStatus, setImgStatus] = useState<Record<string, "saving" | "saved" | "error">>({});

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
          params: {
            page, page_size: pageSize,
            category: categoryFilter,
            search: searchFilter,
            size: sizeFilter,
            source: sourceFilter || undefined,
          },
          headers: { "Accept-Language": "en" },
        }),
        api.get("/store/categories/", { headers: { "Accept-Language": "en" } }),
      ]);
      setProducts(prodRes.data.results);
      setTotalCount(prodRes.data.count);
      setCategories(catRes.data);
      setErr("");
    } catch {
      const msg = "Could not load products/categories.";
      setErr(msg);
      notify({ type: "error", text: msg });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    /* eslint-disable-next-line */
  }, [page, categoryFilter, searchFilter, sizeFilter, sourceFilter]);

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
    setImgDraft({ file: null, color: "", size: "M", sku: "", stock: "", reorder_level: "", is_primary: false });
    setImgStatus({});
    setMediaFile(null); setMediaType("image"); setMediaIsOverlay(false);
    setShowForm(false); setErr("");
  };

  const startEdit = async (p: Product) => {
    try {
      setErr("");
      const { data } = await api.get(`/store/products/${p.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
      setForm({
        name_am: data.name_am ?? "", description_am: data.description_am ?? "",
        name: data.name, description: data.description || "",
        price: data.price, discount_price: data.discount_price || "",
        brand: data.brand || "", tags: data.tags || "",
        category: categories.find((c) => c.slug === data.category_slug)?.id || "",
        is_active: data.is_active ?? true,
      });
      setImgStatus({});
      setShowForm(true);
      return data as ProductDetail;
    } catch (e: any) {
      const msg = e.response?.data?.error || "Could not load product detail.";
      setErr(msg);
      notify({ type: "error", text: msg });
      return null;
    }
  };

  // ============================================================
// DEEP-LINK HANDLER: ?edit=<id>&applyStock=<qty>
// ============================================================
useEffect(() => {
  if (!editParam || deepLinkHandled.current) return;
  if (loading) return; // wait until products list is loaded

  deepLinkHandled.current = true;

  const run = async () => {
    try {
      // 1. Find product in the loaded list
      const target = products.find(
        (p) => p.id === editParam || p.slug === editParam
      );

      if (!target) {
        notify({
          type: "error",
          text: "Product not found on this page.",
        });
        // Clear params anyway
        const next = new URLSearchParams(params);
        next.delete("edit");
        next.delete("applyStock");
        setParams(next, { replace: true });
        return;
      }

      // 2. Open edit modal
      const detail = await startEdit(target);
      if (!detail) return;

      // 3. Apply AI stock suggestion (optional, isolated error handling)
      const qty = Number(applyStockParam);
      if (Number.isFinite(qty) && qty > 0) {
        try {
          const targetImg =
            detail.images?.find((im) => im.is_primary) ||
            detail.images?.[0];

          if (!targetImg) {
            notify({
              type: "error",
              text: `"${detail.name}" has no image/variant yet. Add one first to apply stock.`,
            });
          } else {
            const newStock = Number(targetImg.stock || 0) + Math.ceil(qty);

            await api.patch(
              `/store/products/manage/${detail.id}/images/${targetImg.id}/`,
              { stock: newStock },
              { headers: { "Content-Type": "application/json" } }
            );

            const { data: refreshed } = await api.get(
              `/store/products/${detail.slug}/`,
              { headers: { "Accept-Language": "en" } }
            );
            setEditing(refreshed);

            notify({
              type: "success",
              text: `Applied AI suggestion: added +${Math.ceil(qty)} units to "${detail.name}".`,
            });

            load();
          }
        } catch (stockErr: any) {
          notify({
            type: "error",
            text:
              stockErr?.response?.data?.error ||
              stockErr?.response?.data?.detail ||
              "Could not update stock automatically.",
          });
        }
      }

      // 4. Clean URL params so refresh doesn't re-apply
      const next = new URLSearchParams(params);
      next.delete("edit");
      next.delete("applyStock");
      setParams(next, { replace: true });
    } catch (e: any) {
      notify({
        type: "error",
        text:
          e?.response?.data?.detail ||
          e?.response?.data?.error ||
          "Could not open product from link.",
      });
    }
  };

  run();
  /* eslint-disable-next-line */
}, [editParam, applyStockParam, products, loading]);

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
        notify({ type: "success", text: `Product "${form.name}" updated successfully.` });
      } else {
        const { data } = await api.post("/store/products/create/", fd, { headers: { "Content-Type": "multipart/form-data" } });
        saved = data;
        notify({ type: "success", text: `Product "${form.name}" created successfully.` });
      }

      if (!editing && pendingImages.length > 0) {
        let ok = 0;
        for (const entry of pendingImages) {
          const ifd = new FormData();
          ifd.append("image", entry.file);
          ifd.append("color", entry.color || "");
          ifd.append("size", entry.size || "");
          ifd.append("sku", entry.sku || "");
          ifd.append("stock", entry.stock || "0");
          ifd.append("reorder_level", entry.reorder_level || "5");
          ifd.append("is_primary", entry.is_primary ? "true" : "false");
          try {
            await api.post(`/store/products/manage/${saved.id}/images/`, ifd, { headers: { "Content-Type": "multipart/form-data" } });
            ok++;
          } catch {
            /* counted below */
          }
        }
        if (ok === pendingImages.length) {
          notify({ type: "success", text: `${ok} image(s) uploaded.` });
        } else {
          notify({ type: "error", text: `${pendingImages.length - ok} image(s) failed to upload.` });
        }
        setPendingImages([]);
      }

      const { data: fresh } = await api.get(`/store/products/${saved.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(fresh);
      setShowForm(true);
      load();
    } catch (e: any) {
      const d = e.response?.data;
      const msg = d?.detail || d?.name?.[0] || d?.price?.[0] || JSON.stringify(d) || "Save failed.";
      setErr(msg);
      notify({ type: "error", text: msg });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Product) => {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/store/products/manage/${p.id}/`);
      notify({ type: "success", text: `Product "${p.name}" deleted.` });
      load();
    } catch {
      const msg = "Could not delete product.";
      setErr(msg);
      notify({ type: "error", text: msg });
    }
  };

  const addImageRow = async () => {
    if (!imgDraft.file) { setErr("Choose an image file."); notify({ type: "error", text: "Choose an image file." }); return; }
    if (!editing) {
      setPendingImages([...pendingImages, { ...imgDraft }]);
      setImgDraft({ file: null, color: "", size: "M", sku: "", stock: "", reorder_level: "", is_primary: false });
      notify({ type: "success", text: "Image queued — it will upload after you create the product." });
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
      setImgDraft({ file: null, color: "", size: "M", sku: "", stock: "", reorder_level: "", is_primary: false });
      notify({ type: "success", text: "Image uploaded successfully." });
    } catch (e: any) {
      const msg = e?.response?.data?.image?.[0] || e?.response?.data?.detail || "Image upload failed.";
      setErr(msg);
      notify({ type: "error", text: msg });
    } finally { setImgBusy(false); }
  };

  const patchImage = async (imgId: string, patch: Partial<ProductImage>) => {
    if (!editing) return;
    setImgStatus((s) => ({ ...s, [imgId]: "saving" }));
    try {
      await api.patch(
        `/store/products/manage/${editing.id}/images/${imgId}/`,
        patch,
        { headers: { "Content-Type": "application/json" } }
      );
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
      setImgStatus((s) => ({ ...s, [imgId]: "saved" }));
      setTimeout(() => {
        setImgStatus((s) => {
          const next = { ...s };
          delete next[imgId];
          return next;
        });
      }, 1500);
    } catch (e: any) {
      const msg = e?.response?.data?.error || "Update failed.";
      setErr(msg);
      setImgStatus((s) => ({ ...s, [imgId]: "error" }));
      notify({ type: "error", text: msg });
    }
  };

  const deleteImage = async (imgId: string) => {
    if (!editing) return;
    if (!confirm("Delete this image?")) return;
    try {
      await api.delete(`/store/products/manage/${editing.id}/images/${imgId}/`);
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
      notify({ type: "success", text: "Image deleted." });
    } catch (e: any) {
      const msg = e?.response?.data?.error || "Delete failed.";
      setErr(msg);
      notify({ type: "error", text: msg });
    }
  };

  const removePendingImage = (index: number) => {
    setPendingImages(pendingImages.filter((_, i) => i !== index));
    notify({ type: "success", text: "Queued image removed." });
  };

  const uploadMedia = async () => {
    if (!mediaFile || !editing) {
      if (!editing) { setErr("Save the product first."); notify({ type: "error", text: "Save the product first." }); }
      return;
    }
    setMediaBusy(true); setErr("");
    try {
      const fd = new FormData();
      fd.append("file", mediaFile);
      fd.append("media_type", mediaType);
      fd.append("is_overlay", mediaIsOverlay ? "true" : "false");
      if (mediaIsOverlay && mediaImageId) fd.append("image", mediaImageId);
      if (mediaType === "image" && mediaIsOverlay) {
        fd.append("overlay_x", mediaOverlayX);
        fd.append("overlay_y", mediaOverlayY);
        fd.append("overlay_width", mediaOverlayW);
      }
      await api.post(`/store/products/manage/${editing.id}/media/`, fd, { headers: { "Content-Type": "multipart/form-data" } });
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
      setMediaFile(null); setMediaIsOverlay(false);
      notify({ type: "success", text: `${mediaType === "video" ? "Video" : "Image"} uploaded successfully.` });
    } catch {
      const msg = "Media upload failed — check connection.";
      setErr(msg);
      notify({ type: "error", text: msg });
    } finally { setMediaBusy(false); }
  };

  const deleteMedia = async (m: MediaItem) => {
    if (!editing) return;
    if (!confirm("Delete this media file?")) return;
    try {
      await api.delete(`/store/products/manage/${editing.id}/media/${m.id}/`);
      const { data } = await api.get(`/store/products/${editing.slug}/`, { headers: { "Accept-Language": "en" } });
      setEditing(data);
      notify({ type: "success", text: "Media deleted." });
    } catch (e: any) {
      const msg = e?.response?.data?.detail || "Could not delete media.";
      setErr(msg);
      notify({ type: "error", text: msg });
    }
  };

  return (
    <div className="p-3 md:p-4 w-full flex flex-col h-[calc(100vh-64px)] relative">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <div className="pb-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h4 className="text-lg font-bold">Products</h4>
              <span className="text-[10px] text-gray-500 bg-gray-200 dark:bg-gray-800 px-1.5 py-0.5 rounded-full">{totalCount}</span>
            </div>
            {sourceFilter !== "supplier" && (
              <button
                onClick={() => { resetForm(); setShowForm(true); }}
                className="flex items-center gap-1 bg-blue-600 text-white px-2.5 py-1 rounded text-xs hover:bg-blue-700"
              >
                <Plus size={14} /> Create
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="absolute left-2 top-1.5 text-gray-400" size={14} />
              <input
                type="text" placeholder="Search..." value={searchFilter}
                onChange={(e) => updateParam("search", e.target.value)}
                className="w-full pl-7 pr-2 py-1 border rounded text-xs bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 outline-none"
              />
            </div>
            <select
              value={sizeFilter} onChange={(e) => updateParam("size", e.target.value)}
              className="border rounded px-2 py-1 text-xs bg-white dark:bg-gray-800 dark:border-gray-700"
            >
              <option value="">All sizes</option>
              {SIZE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={categoryFilter} onChange={(e) => updateParam("category", e.target.value)}
              className="border rounded px-2 py-1 text-xs bg-white dark:bg-gray-800 dark:border-gray-700"
            >
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
            <select
              value={sourceFilter} onChange={(e) => updateParam("source", e.target.value)}
              className="border rounded px-2 py-1 text-xs bg-white dark:bg-gray-800 dark:border-gray-700"
            >
              <option value="">All sources</option>
              <option value="manual">Manual</option>
              <option value="supplier">Supplier</option>
            </select>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden mt-3">
        <div className="flex flex-col h-full overflow-hidden">
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">Loading…</div>
          ) : (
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
                          {p.primary_image
                            ? <img src={p.primary_image} className="w-8 h-8 object-cover rounded border" />
                            : <div className="w-8 h-8 bg-gray-100 rounded border flex items-center justify-center"><ImageIcon size={12} className="text-gray-400" /></div>}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium truncate">{p.name}</span>
                              {p.source === "supplier" ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300">Supplier</span>
                              ) : (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">Manual</span>
                              )}
                            </div>
                          </div>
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
              {err && (
                <p className="text-red-600 text-xs mb-3 bg-red-50 dark:bg-red-900/20 p-2 rounded flex items-start gap-1.5">
                  <XCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{err}</span>
                </p>
              )}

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
                  <select
                    value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none"
                  >
                    <option value="">— Uncategorized —</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Description</span>
                  <textarea
                    rows={2} value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">መግለጫ (አማርኛ)</span>
                  <textarea
                    rows={2} value={form.description_am}
                    onChange={(e) => setForm({ ...form, description_am: e.target.value })}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                  <span>Product is active (visible to customers)</span>
                </div>
                <button
                  disabled={saving}
                  className="w-full bg-blue-600 text-white py-1.5 rounded text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? "Saving…" : editing ? "Save Product Fields" : "Create Product"}
                </button>
              </form>

              {/* ---- IMAGES & STOCK ---- */}
              <section className="mt-6 border-t border-gray-200 dark:border-gray-800 pt-4">
                <h3 className="text-sm font-semibold mb-2">Images &amp; Stock</h3>
                {editing && editing.images.length > 0 && (
                  <div className="space-y-1.5 mb-3">
                    {editing.images.map((img) => (
                      <div key={img.id} className="flex flex-wrap items-center gap-2 border rounded p-2 bg-gray-50 dark:bg-gray-800/40">
                        <img src={img.url} className="w-10 h-10 object-cover rounded border" />
                        <input
                          className="w-24 border rounded px-2 text-[11px] bg-white dark:bg-gray-800" placeholder="Color name"
                          value={img.color} onChange={(e) => patchImage(img.id, { color: e.target.value })}
                        />
                        <select
                          className="w-16 border rounded text-[11px] bg-white dark:bg-gray-800" value={img.size}
                          onChange={(e) => patchImage(img.id, { size: e.target.value })}
                        >
                          <option value="">Size</option>
                          {SIZE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <div className="flex items-center gap-1 text-[10px]">
                          <span>Stock:</span>
                          <InlineNumber
                            value={img.stock}
                            onCommit={(v) => patchImage(img.id, { stock: v })}
                            className="w-14 border rounded px-1 text-[11px] bg-white dark:bg-gray-800"
                          />
                        </div>
                        <div className="flex items-center gap-1 text-[10px]">
                          <span>Reorder:</span>
                          <InlineNumber
                            value={img.reorder_level}
                            onCommit={(v) => patchImage(img.id, { reorder_level: v })}
                            className="w-14 border rounded px-1 text-[11px] bg-white dark:bg-gray-800"
                          />
                        </div>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          img.availability === "out" ? "bg-red-100 text-red-700"
                            : img.availability === "low" ? "bg-yellow-100 text-yellow-700"
                              : "bg-green-100 text-green-700"
                        }`}>{img.availability}</span>

                        {imgStatus[img.id] === "saving" && (
                          <span className="text-[10px] text-gray-400">saving…</span>
                        )}
                        {imgStatus[img.id] === "saved" && (
                          <span className="text-[10px] text-green-600 flex items-center gap-0.5">
                            <CheckCircle2 size={10} /> saved
                          </span>
                        )}
                        {imgStatus[img.id] === "error" && (
                          <span className="text-[10px] text-red-600 flex items-center gap-0.5">
                            <XCircle size={10} /> failed
                          </span>
                        )}

                        <div className="ml-auto flex items-center gap-2">
                          <label className="flex items-center gap-0.5 text-[10px]" title="Set as Primary">
                            <Star size={11} className={img.is_primary ? "fill-yellow-500 text-yellow-500" : "text-gray-400"} />
                            <input
                              type="checkbox" className="hidden" checked={img.is_primary}
                              onChange={(e) => patchImage(img.id, { is_primary: e.target.checked })}
                            />
                          </label>
                          <button type="button" onClick={() => deleteImage(img.id)} className="text-red-600"><Trash2 size={12} /></button>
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
                        <span className="text-[11px] w-14 text-right">Stock: {v.stock || "0"}</span>
                        <button type="button" onClick={() => removePendingImage(i)} className="text-red-600 ml-auto"><Trash2 size={12} /></button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 bg-gray-50 dark:bg-gray-800/30 p-3 rounded border dark:border-gray-800">
                  <div className="col-span-2 text-xs font-medium mb-1">Add image</div>
                  <div className="col-span-2">
                    <FilePicker
                      file={imgDraft.file}
                      onChange={(f) => setImgDraft({ ...imgDraft, file: f })}
                      accept="image/*"
                      label="Choose image file"
                      icon={<FileImage size={12} />}
                    />
                  </div>
                  <input
                    className="border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800" placeholder="Color name (e.g. Black, Red)"
                    value={imgDraft.color} onChange={(e) => setImgDraft({ ...imgDraft, color: e.target.value })}
                  />
                  <select
                    className="border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800" value={imgDraft.size}
                    onChange={(e) => setImgDraft({ ...imgDraft, size: e.target.value })}
                  >
                    <option value="">Select Size</option>
                    {SIZE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <div className="flex gap-2">
                    <input
                      type="number" className="w-full border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800" placeholder="Stock"
                      value={imgDraft.stock} onChange={(e) => setImgDraft({ ...imgDraft, stock: e.target.value })}
                    />
                    <input
                      type="number" className="w-full border rounded px-2 py-1.5 text-[11px] bg-white dark:bg-gray-800" placeholder="Low stock threshold"
                      value={imgDraft.reorder_level} onChange={(e) => setImgDraft({ ...imgDraft, reorder_level: e.target.value })}
                    />
                  </div>
                  <button
                    type="button" disabled={imgBusy || !imgDraft.file} onClick={addImageRow}
                    className="bg-emerald-600 text-white rounded text-[11px] py-1.5 hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {imgBusy ? "Uploading…" : editing ? "+ Upload image" : "+ Queue image"}
                  </button>
                </div>
              </section>

              {/* ---- MEDIA ---- */}
              {editing && (
                <section className="mt-6 border-t border-gray-200 dark:border-gray-800 pt-4 pb-4">
                  <h3 className="text-sm font-semibold mb-2 flex items-center gap-1"><Video size={14} />Gallery Media (overlay / video)</h3>
                  {editing.media && editing.media.length > 0 && (
                    <div className="grid grid-cols-4 gap-1.5 mb-3">
                      {editing.media.map((m) => (
                        <div key={m.id} className="relative group aspect-square border rounded bg-white dark:bg-gray-800 flex items-center justify-center">
                          {m.media_type === "video" ? <Video size={16} /> : <img src={m.url} className="w-full h-full object-cover" />}
                          {m.is_overlay && <span className="absolute top-0.5 left-0.5 bg-purple-600 text-white text-[8px] px-1 rounded">Overlay</span>}
                          <button
                            type="button" onClick={() => deleteMedia(m)}
                            className="absolute -top-1.5 -right-1.5 bg-red-600 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px]"
                          >✕</button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <select
                      value={mediaType} onChange={(e) => setMediaType(e.target.value as "image" | "video")}
                      className="w-full border rounded px-1.5 py-1 text-[11px] bg-white dark:bg-gray-800"
                    >
                      <option value="image">Image</option>
                      <option value="video">Video</option>
                    </select>

                    <FilePicker
                      file={mediaFile}
                      onChange={setMediaFile}
                      accept={mediaType === "image" ? "image/*" : "video/*"}
                      label={mediaType === "image" ? "Choose image file" : "Choose video file"}
                      icon={mediaType === "image" ? <FileImage size={12} /> : <Film size={12} />}
                    />

                    {mediaType === "image" && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <input type="checkbox" checked={mediaIsOverlay} onChange={(e) => setMediaIsOverlay(e.target.checked)} />
                        <span>Is Overlay (e.g. back view)</span>
                      </div>
                    )}
                    {mediaIsOverlay && mediaType === "image" && (
                      <label className="block text-[11px] mt-2">
                        <span className="text-gray-500">Attach overlay to specific color:</span>
                        <select
                          value={mediaImageId} onChange={(e) => setMediaImageId(e.target.value)}
                          className="w-full border rounded px-1.5 py-1 mt-1 bg-white dark:bg-gray-800"
                        >
                          <option value="">-- All Colors (Global) --</option>
                          {editing?.images.map((img) => (
                            <option key={img.id} value={img.id}>{img.color || "Unnamed Color"} (Stock: {img.stock})</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <button
                      type="button" disabled={mediaBusy || !mediaFile} onClick={uploadMedia}
                      className="w-full bg-purple-600 text-white py-1.5 rounded text-xs font-medium hover:bg-purple-700 disabled:opacity-50"
                    >
                      {mediaBusy ? "Uploading…" : `Upload ${mediaType}`}
                    </button>
                  </div>
                </section>
              )}

              {/* ---- TIME-LIMITED % DISCOUNT ---- */}
              {editing && (
                <section className="mt-4 border-t border-gray-200 dark:border-gray-800 pt-4">
                  <h3 className="text-sm font-semibold mb-2 flex items-center gap-1"><Percent size={14} />Time-Limited % Discount</h3>
                  <TimeDiscountEditor productId={editing.id} onNotify={notify} />
                </section>
              )}

              {/* ---- ADVERTISEMENT ---- */}
              {editing && (
                <section className="mt-4 border-t border-gray-200 dark:border-gray-800 pt-4 pb-2">
                  <h3 className="text-sm font-semibold mb-2 flex items-center gap-1"><Megaphone size={14} />Advertise this product</h3>
                  <AdvertisementEditor productId={editing.id} onNotify={notify} />
                </section>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}