"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { formatBDT, paisaToTaka, takaToPaisa } from "@greennest/shared";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

interface ProductRow {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  sku: string;
  description: string;
  pricePaisa: number;
  discountPricePaisa: number | null;
  stock: number;
  reservedStock: number;
  hasVariants: boolean;
  isPublished: boolean;
  isFeatured: boolean;
  isLivePlant: boolean;
  botanicalName: string | null;
  sunlight: string | null;
  watering: string | null;
  category: { name: string };
  images: Array<{ url: string; publicId: string }>;
}

export function AdminCatalogTab() {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Category Form
  const [catName, setCatName] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [catDesc, setCatDesc] = useState("");

  // Product Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [sku, setSku] = useState("");
  const [priceTaka, setPriceTaka] = useState("");
  const [discountTaka, setDiscountTaka] = useState("");
  const [stock, setStock] = useState("10");
  const [description, setDescription] = useState("");
  const [botanicalName, setBotanicalName] = useState("");
  const [sunlight, setSunlight] = useState("");
  const [watering, setWatering] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);
  const [isPublished, setIsPublished] = useState(true);
  const [uploadedImages, setUploadedImages] = useState<
    Array<{ url: string; publicId: string }>
  >([]);
  const [uploading, setUploading] = useState(false);

  const loadCatalog = useCallback(async () => {
    try {
      const [cats, prods] = await Promise.all([
        apiFetch<CategoryRow[]>("/admin/categories"),
        apiFetch<ProductRow[]>("/admin/products"),
      ]);
      setCategories(cats);
      setProducts(prods);
      if (cats[0] && !categoryId) setCategoryId(cats[0].id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load catalog.");
    } finally {
      setLoading(false);
    }
  }, [categoryId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalog();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCatalog]);

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch("/admin/categories", {
        method: "POST",
        body: JSON.stringify({
          name: catName,
          slug: catSlug,
          description: catDesc || null,
        }),
      });
      toast.success("Category created.");
      setCatName("");
      setCatSlug("");
      setCatDesc("");
      await loadCatalog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Category creation failed.");
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPG, PNG, and WebP images are allowed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be 5MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<{ url: string; publicId: string }>("/admin/uploads/image", {
        method: "POST",
        body: fd,
      });
      setUploadedImages((prev) => [...prev, res]);
      toast.success("Image uploaded to Cloudinary.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function startEditProduct(p: ProductRow) {
    setEditingId(p.id);
    setCategoryId(p.categoryId);
    setName(p.name);
    setSlug(p.slug);
    setSku(p.sku);
    setPriceTaka(String(paisaToTaka(p.pricePaisa)));
    setDiscountTaka(p.discountPricePaisa ? String(paisaToTaka(p.discountPricePaisa)) : "");
    setStock(String(p.stock));
    setDescription(p.description);
    setBotanicalName(p.botanicalName ?? "");
    setSunlight(p.sunlight ?? "");
    setWatering(p.watering ?? "");
    setIsFeatured(p.isFeatured);
    setIsPublished(p.isPublished);
    setUploadedImages(p.images);
  }

  function resetProductForm() {
    setEditingId(null);
    setName("");
    setSlug("");
    setSku("");
    setPriceTaka("");
    setDiscountTaka("");
    setStock("10");
    setDescription("");
    setBotanicalName("");
    setSunlight("");
    setWatering("");
    setIsFeatured(false);
    setIsPublished(true);
    setUploadedImages([]);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        categoryId,
        name,
        slug,
        sku,
        description,
        pricePaisa: takaToPaisa(Number(priceTaka)),
        discountPricePaisa: discountTaka ? takaToPaisa(Number(discountTaka)) : null,
        stock: Number(stock) || 0,
        hasVariants: false,
        isPublished,
        isFeatured,
        isLivePlant: true,
        botanicalName: botanicalName || null,
        sunlight: sunlight || null,
        watering: watering || null,
        images: uploadedImages.map((img, idx) => ({
          url: img.url,
          publicId: img.publicId,
          sortOrder: idx,
          isPrimary: idx === 0,
        })),
        variants: [],
      };

      if (editingId) {
        await apiFetch(`/admin/products/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast.success("Product updated.");
      } else {
        await apiFetch("/admin/products", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("Product created.");
      }
      resetProductForm();
      await loadCatalog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save product.");
    }
  }

  async function handleDeleteProduct(id: string) {
    try {
      await apiFetch(`/admin/products/${id}`, { method: "DELETE" });
      toast.success("Product removed or archived.");
      await loadCatalog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  if (loading) {
    return <div className="py-10 text-center text-sm text-muted">Loading catalog...</div>;
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Category Form */}
        <Card className="p-5">
          <h2 className="font-display text-lg font-semibold">Add Category</h2>
          <form onSubmit={handleCreateCategory} className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Category Name *
                </label>
                <Input
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g., Indoor Plants"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  URL Slug *
                </label>
                <Input
                  value={catSlug}
                  onChange={(e) => setCatSlug(e.target.value.toLowerCase())}
                  placeholder="e.g., indoor-plants"
                  required
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Short Description
              </label>
              <Input
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Short description..."
              />
            </div>
            <Button type="submit" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Create Category
            </Button>
          </form>
        </Card>

        {/* Product Form */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">
              {editingId ? "Edit Product" : "Add Product"}
            </h2>
            {editingId && (
              <Button size="sm" variant="ghost" onClick={resetProductForm}>
                Cancel Edit
              </Button>
            )}
          </div>
          <form onSubmit={handleSaveProduct} className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Category *
                </label>
                <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  SKU (Unique Code) *
                </label>
                <Input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="e.g., GN-IND-003" required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Product Name *
                </label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Snake Plant Laurentii" required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  URL Slug *
                </label>
                <Input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase())}
                  placeholder="e.g., snake-plant-laurentii"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Regular Price (BDT ৳) *
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={priceTaka}
                  onChange={(e) => setPriceTaka(e.target.value)}
                  placeholder="e.g., 550"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Discount Price (Optional ৳)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={discountTaka}
                  onChange={(e) => setDiscountTaka(e.target.value)}
                  placeholder="Leave blank if no discount"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Stock Quantity (On-Hand) *
                </label>
                <Input
                  type="number"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  placeholder="e.g., 25"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Botanical Name (Optional)
                </label>
                <Input
                  value={botanicalName}
                  onChange={(e) => setBotanicalName(e.target.value)}
                  placeholder="e.g., Dracaena trifasciata"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Sunlight Requirement (Optional)
                </label>
                <Input
                  value={sunlight}
                  onChange={(e) => setSunlight(e.target.value)}
                  placeholder="e.g., Low to bright indirect light"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Watering Instructions (Optional)
                </label>
                <Input
                  value={watering}
                  onChange={(e) => setWatering(e.target.value)}
                  placeholder="e.g., Every 10–14 days"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Product Description *
              </label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detailed product description..."
                required
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                />
                Published
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                />
                Featured
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-cream px-3 py-1.5 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? "Uploading..." : "Upload Image (Cloudinary)"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            {uploadedImages.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {uploadedImages.map((img) => (
                  <div key={img.publicId} className="relative h-14 w-14 overflow-hidden rounded-lg border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt="" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setUploadedImages((prev) =>
                          prev.filter((i) => i.publicId !== img.publicId),
                        )
                      }
                      className="absolute right-0.5 top-0.5 rounded bg-black/70 px-1 text-[10px] text-white"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <Button type="submit">{editingId ? "Update Product" : "Create Product"}</Button>
          </form>
        </Card>
      </div>

      {/* Product List */}
      <Card className="p-5">
        <h2 className="mb-4 font-display text-lg font-semibold">
          Products ({products.length})
        </h2>
        <div className="space-y-2.5">
          {products.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{p.name}</span>
                  <Badge variant={p.isPublished ? "sage" : "warning"}>
                    {p.isPublished ? "Published" : "Draft"}
                  </Badge>
                </div>
                <p className="text-xs text-muted">
                  {p.category.name} • SKU: {p.sku} • {formatBDT(p.pricePaisa)} • Stock: {p.stock} (Reserved: {p.reservedStock})
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => startEditProduct(p)}>
                  Edit
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleDeleteProduct(p.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
