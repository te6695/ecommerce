import { useEffect, useState } from "react";
import api from "../../api/axios";
import { Plus, X } from "lucide-react";

type Category = {
  id: string;
  name: string;
  name_am: string;
  slug: string;
  description: string;
  description_am: string;
  image: string | null;
  is_active: boolean;
};

export default function ManageCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<Category | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState("");
  const [nameAm, setNameAm] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionAm, setDescriptionAm] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [image, setImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/categories/", {
        headers: { "Accept-Language": "en" },
      });
      setCategories(data);
    } catch {
      setErr("Could not load categories.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const resetForm = () => {
    setEditing(null);
    setName("");
    setNameAm("");
    setDescription("");
    setDescriptionAm("");
    setIsActive(true);
    setImage(null);
    setShowForm(false);
    setErr("");
  };

  const startEdit = (c: Category) => {
    setEditing(c);
    setName(c.name);
    setNameAm(c.name_am ?? "");
    setDescription(c.description ?? "");
    setDescriptionAm(c.description_am ?? "");
    setIsActive(c.is_active !== false);
    setImage(null);
    setShowForm(true);
    setErr("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      const form = new FormData();
      form.append("name", name);
      form.append("name_am", nameAm);
      form.append("description", description);
      form.append("description_am", descriptionAm);
      form.append("is_active", isActive ? "true" : "false");

      if (!editing) {
        const generatedSlug = name
          .toLowerCase()
          .trim()
          .replace(/[^\w\s-]/g, "")
          .replace(/[\s_-]+/g, "-")
          .replace(/^-+|-+$/g, "");
        form.append("slug", generatedSlug);
      }

      if (image) form.append("image", image);

      if (editing) {
        await api.patch(`/store/categories/${editing.id}/`, form, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        await api.post("/store/categories/create/", form, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      resetForm();
      load();
    } catch (e: any) {
      const d = e.response?.data;
      setErr(
        d?.name?.[0] ||
          d?.slug?.[0] ||
          d?.name_am?.[0] ||
          d?.error ||
          d?.detail ||
          JSON.stringify(d) ||
          "Could not save category."
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async (c: Category) => {
    if (!confirm(`Delete category "${c.name}"?`)) return;
    try {
      await api.delete(`/store/categories/${c.id}/`);
      load();
    } catch {
      setErr("Could not delete category.");
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto relative">
      <div className="flex justify-between items-center mb-4">
        <h5 className="text-xl font-bold">Categories</h5>
        <button
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="flex items-center gap-1 bg-blue-600 text-white px-3 py-1.5 rounded text-sm hover:bg-blue-700 transition-colors"
        >
          <Plus size={20} /> Create Category
        </button>
      </div>

      {/* Full-width list */}
      <div className="overflow-x-auto">
        {loading ? (
          <p className="text-gray-500 text-sm">Loading…</p>
        ) : categories.length === 0 ? (
          <p className="text-gray-500 text-sm">No categories yet.</p>
        ) : (
          <table className="w-full border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 text-xs uppercase text-gray-500">
              <tr>
                <th className="text-left p-2 font-medium">Name</th>
                <th className="text-left p-2 font-medium">Slug</th>
                <th className="text-right p-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {categories.map((c) => (
                <tr
                  key={c.id}
                  className="hover:bg-gray-50 dark:hover:bg-gray-800/50"
                >
                  <td className="p-2 font-medium">{c.name}</td>
                  <td className="p-2 text-gray-500 text-xs">{c.slug}</td>
                  <td className="p-2 text-right whitespace-nowrap">
                    <button
                      onClick={() => startEdit(c)}
                      className="text-blue-600 hover:text-blue-800 mr-2 text-xs font-medium"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => remove(c)}
                      className="text-red-600 hover:text-red-800 text-xs font-medium"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal Overlay */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <aside className="bg-white dark:bg-gray-900 rounded-lg shadow-xl flex flex-col w-full max-w-lg max-h-[90vh] overflow-hidden border border-gray-200 dark:border-gray-700">
            <div className="flex justify-between items-center px-4 py-3 border-b bg-gray-50 dark:bg-gray-800/50">
              <h2 className="font-semibold text-sm">
                {editing ? "Edit category" : "New category"}
              </h2>
              <button
                onClick={resetForm}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {err && (
                <p className="text-red-600 text-xs mb-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2">
                  {err}
                </p>
              )}

              <form onSubmit={submit} className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    Name (English)
                  </span>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    ስም (አማርኛ)
                  </span>
                  <input
                    value={nameAm}
                    onChange={(e) => setNameAm(e.target.value)}
                    placeholder="ለምሳሌ፡ ኤሌክትሮኒክስ"
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    Description (English)
                  </span>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    መግለጫ (አማርኛ)
                  </span>
                  <textarea
                    rows={2}
                    value={descriptionAm}
                    onChange={(e) => setDescriptionAm(e.target.value)}
                    className="mt-1 w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    Image
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setImage(e.target.files?.[0] || null)}
                    className="mt-1 w-full text-xs text-gray-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="catActive"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label
                    htmlFor="catActive"
                    className="text-xs text-gray-700 dark:text-gray-300"
                  >
                    Active
                  </label>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    disabled={saving}
                    className="flex-1 bg-blue-600 text-white py-1.5 rounded text-sm hover:bg-blue-700 disabled:opacity-50 transition-colors"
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
        </div>
      )}
    </div>
  );
}