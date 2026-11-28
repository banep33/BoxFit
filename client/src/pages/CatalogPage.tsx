import React, { useState, useEffect } from 'react';
import { BoxType, CarrierTariff, Product } from '@boxfit/shared';
import {
  fetchCatalog,
  createProduct,
  updateProduct,
  deleteProduct,
  createBox,
  updateBox,
  deleteBox,
  updateCarrier
} from '../api/client.js';
import {
  Package,
  Box,
  Truck,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  AlertTriangle,
  ShieldCheck,
  ArrowUp
} from 'lucide-react';

export const CatalogPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'products' | 'boxes' | 'carriers'>('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [boxes, setBoxes] = useState<BoxType[]>([]);
  const [carriers, setCarriers] = useState<CarrierTariff[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Edit / New Modal State
  const [isProductModalOpen, setIsProductModalOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [isBoxModalOpen, setIsBoxModalOpen] = useState<boolean>(false);
  const [editingBox, setEditingBox] = useState<BoxType | null>(null);

  useEffect(() => {
    loadCatalog();
  }, []);

  async function loadCatalog() {
    try {
      setIsLoading(true);
      setError(null);
      const data = await fetchCatalog();
      setProducts(data.products);
      setBoxes(data.boxes);
      setCarriers(data.carriers);
    } catch (err: any) {
      setError(err.message || 'Failed to load catalog');
    } finally {
      setIsLoading(false);
    }
  }

  // Product CRUD Handlers
  const handleSaveProduct = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const prodData = {
      sku: formData.get('sku') as string,
      name: formData.get('name') as string,
      category: formData.get('category') as string,
      lengthCm: parseFloat(formData.get('lengthCm') as string),
      widthCm: parseFloat(formData.get('widthCm') as string),
      heightCm: parseFloat(formData.get('heightCm') as string),
      weightKg: parseFloat(formData.get('weightKg') as string),
      fragile: formData.get('fragile') === 'on',
      uprightOnly: formData.get('uprightOnly') === 'on',
      color: formData.get('color') as string
    };

    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, prodData);
      } else {
        await createProduct(prodData);
      }
      setIsProductModalOpen(false);
      setEditingProduct(null);
      loadCatalog();
    } catch (err: any) {
      setError(err.message || 'Failed to save product');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm('Are you sure you want to delete this SKU?')) return;
    try {
      await deleteProduct(id);
      loadCatalog();
    } catch (err: any) {
      setError(err.message || 'Failed to delete product');
    }
  };

  // Box CRUD Handlers
  const handleSaveBox = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const boxData = {
      code: formData.get('code') as string,
      name: formData.get('name') as string,
      lengthCm: parseFloat(formData.get('lengthCm') as string),
      widthCm: parseFloat(formData.get('widthCm') as string),
      heightCm: parseFloat(formData.get('heightCm') as string),
      maxWeightKg: parseFloat(formData.get('maxWeightKg') as string),
      boxCostEur: parseFloat(formData.get('boxCostEur') as string),
      cardboardWeightKg: parseFloat(formData.get('cardboardWeightKg') as string),
      active: formData.get('active') === 'on'
    };

    try {
      if (editingBox) {
        await updateBox(editingBox.id, boxData);
      } else {
        await createBox(boxData);
      }
      setIsBoxModalOpen(false);
      setEditingBox(null);
      loadCatalog();
    } catch (err: any) {
      setError(err.message || 'Failed to save box');
    }
  };

  const handleDeleteBox = async (id: string) => {
    if (!confirm('Are you sure you want to delete this box?')) return;
    try {
      await deleteBox(id);
      loadCatalog();
    } catch (err: any) {
      setError(err.message || 'Failed to delete box');
    }
  };

  const handleToggleBoxActive = async (box: BoxType) => {
    try {
      await updateBox(box.id, { active: !box.active });
      loadCatalog();
    } catch (err: any) {
      setError(err.message || 'Failed to toggle box status');
    }
  };

  return (
    <div className="space-y-4">
      {/* Tab Switcher & Action Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
          <button
            onClick={() => setActiveTab('products')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
              activeTab === 'products'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-4 h-4" />
            Products & SKUs ({products.length})
          </button>
          <button
            onClick={() => setActiveTab('boxes')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
              activeTab === 'boxes'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Box className="w-4 h-4" />
            Carton Fleet ({boxes.length})
          </button>
          <button
            onClick={() => setActiveTab('carriers')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
              activeTab === 'carriers'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="w-4 h-4" />
            Carrier Tariffs ({carriers.length})
          </button>
        </div>

        {activeTab === 'products' && (
          <button
            onClick={() => {
              setEditingProduct(null);
              setIsProductModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" /> Add New SKU
          </button>
        )}

        {activeTab === 'boxes' && (
          <button
            onClick={() => {
              setEditingBox(null);
              setIsBoxModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Box Dimension
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {/* Tab 1: Products Table */}
      {activeTab === 'products' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">SKU & Color</th>
                <th className="py-2.5 px-3">Product Name</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Dimensions (L×W×H)</th>
                <th className="py-2.5 px-3">Weight</th>
                <th className="py-2.5 px-3">Rules</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map(p => (
                <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-3 font-mono font-bold text-slate-900 flex items-center gap-2">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: p.color }}
                    />
                    {p.sku}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-800">{p.name}</td>
                  <td className="py-2.5 px-3 text-slate-500">{p.category}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-700">
                    {p.lengthCm} × {p.widthCm} × {p.heightCm} cm
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">{p.weightKg} kg</td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      {p.fragile && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                          Fragile
                        </span>
                      )}
                      {p.uprightOnly && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800">
                          Upright
                        </span>
                      )}
                      {!p.fragile && !p.uprightOnly && (
                        <span className="text-slate-400 text-[11px]">Free rotation</span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1">
                    <button
                      onClick={() => {
                        setEditingProduct(p);
                        setIsProductModalOpen(true);
                      }}
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-indigo-600"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteProduct(p.id)}
                      className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Boxes Table */}
      {activeTab === 'boxes' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Box Code</th>
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Dimensions (L×W×H)</th>
                <th className="py-2.5 px-3">Volume</th>
                <th className="py-2.5 px-3">Max Wt</th>
                <th className="py-2.5 px-3">Carton Cost</th>
                <th className="py-2.5 px-3">Active</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {boxes.map(b => {
                const volLiters = ((b.lengthCm * b.widthCm * b.heightCm) / 1000).toFixed(1);
                return (
                  <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                      {b.code}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{b.name}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-700">
                      {b.lengthCm} × {b.widthCm} × {b.heightCm} cm
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{volLiters} L</td>
                    <td className="py-2.5 px-3 text-slate-700">{b.maxWeightKg} kg</td>
                    <td className="py-2.5 px-3 font-bold text-slate-800">€{b.boxCostEur.toFixed(2)}</td>
                    <td className="py-2.5 px-3">
                      <button
                        onClick={() => handleToggleBoxActive(b)}
                        data-testid={`box-toggle-${b.id}`}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                          b.active
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {b.active ? 'ACTIVE' : 'DISABLED'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1">
                      <button
                        onClick={() => {
                          setEditingBox(b);
                          setIsBoxModalOpen(true);
                        }}
                        className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-indigo-600"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteBox(b.id)}
                        className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Carriers Tariffs */}
      {activeTab === 'carriers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {carriers.map(c => (
            <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">{c.name}</h3>
                  <span className="text-[11px] text-slate-500">DIM Divisor: {c.dimDivisor}</span>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                  Fallback Overweight: €{c.overweightPerKgEur}/kg
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">Weight Tiers:</div>
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {c.tiers.map((t, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between text-xs p-1.5 rounded bg-slate-50 border border-slate-100"
                    >
                      <span className="text-slate-600">Up to {t.maxBillableKg} kg</span>
                      <span className="font-bold text-slate-900">€{t.priceEur.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Edit / Create Modal */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-sm">
                {editingProduct ? 'Edit Product SKU' : 'Add New Product SKU'}
              </h3>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">SKU</label>
                  <input
                    name="sku"
                    defaultValue={editingProduct?.sku || ''}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50 focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Category</label>
                  <input
                    name="category"
                    defaultValue={editingProduct?.category || 'General'}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50 focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Product Name</label>
                <input
                  name="name"
                  defaultValue={editingProduct?.name || ''}
                  required
                  className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50 focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Length (cm)</label>
                  <input
                    name="lengthCm"
                    type="number"
                    step="0.1"
                    min="1"
                    defaultValue={editingProduct?.lengthCm || 15}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Width (cm)</label>
                  <input
                    name="widthCm"
                    type="number"
                    step="0.1"
                    min="1"
                    defaultValue={editingProduct?.widthCm || 10}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Height (cm)</label>
                  <input
                    name="heightCm"
                    type="number"
                    step="0.1"
                    min="1"
                    defaultValue={editingProduct?.heightCm || 8}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Weight (kg)</label>
                  <input
                    name="weightKg"
                    type="number"
                    step="0.05"
                    min="0.05"
                    defaultValue={editingProduct?.weightKg || 0.5}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">3D Mesh Color</label>
                  <input
                    name="color"
                    type="color"
                    defaultValue={editingProduct?.color || '#3b82f6'}
                    className="w-full h-9 p-1 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 pt-2">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    name="fragile"
                    type="checkbox"
                    defaultChecked={editingProduct?.fragile || false}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-700">Fragile (Nothing heavy above)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    name="uprightOnly"
                    type="checkbox"
                    defaultChecked={editingProduct?.uprightOnly || false}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-700">Upright Only (Bottles)</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                >
                  Save SKU
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Box Edit / Create Modal */}
      {isBoxModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-sm">
                {editingBox ? 'Edit Box Type' : 'Add New Box Type'}
              </h3>
              <button
                onClick={() => setIsBoxModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBox} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Code</label>
                  <input
                    name="code"
                    defaultValue={editingBox?.code || ''}
                    required
                    placeholder="e.g. BOX-CUSTOM"
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Box Name</label>
                  <input
                    name="name"
                    defaultValue={editingBox?.name || ''}
                    required
                    placeholder="e.g. Box Custom Size"
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Length (cm)</label>
                  <input
                    name="lengthCm"
                    type="number"
                    step="0.5"
                    min="5"
                    defaultValue={editingBox?.lengthCm || 32}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Width (cm)</label>
                  <input
                    name="widthCm"
                    type="number"
                    step="0.5"
                    min="5"
                    defaultValue={editingBox?.widthCm || 24}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Height (cm)</label>
                  <input
                    name="heightCm"
                    type="number"
                    step="0.5"
                    min="5"
                    defaultValue={editingBox?.heightCm || 18}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Max Weight (kg)</label>
                  <input
                    name="maxWeightKg"
                    type="number"
                    step="1"
                    min="1"
                    defaultValue={editingBox?.maxWeightKg || 15}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Carton Cost (€)</label>
                  <input
                    name="boxCostEur"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={editingBox?.boxCostEur || 0.85}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Tare Wt (kg)</label>
                  <input
                    name="cardboardWeightKg"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={editingBox?.cardboardWeightKg || 0.28}
                    required
                    className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    name="active"
                    type="checkbox"
                    defaultChecked={editingBox?.active ?? true}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-700">Active (Included in 3D optimization)</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsBoxModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                >
                  Save Box
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
