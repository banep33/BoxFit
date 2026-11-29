import React, { useState, useEffect, useMemo } from 'react';
import { BoxType, CarrierTariff, CarrierTier, Product } from '@boxfit/shared';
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
  ShieldAlert,
  ArrowUpFromLine
} from 'lucide-react';
import { Dim, EmptyState, Modal, Swatch } from '../components/ui.js';
import { useToast } from '../components/Toast.js';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="field-label">{label}</span>
    {children}
  </label>
);

export const CatalogPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'products' | 'boxes' | 'carriers'>('products');
  const [allProducts, setProducts] = useState<Product[]>([]);
  const [allBoxes, setBoxes] = useState<BoxType[]>([]);
  // Deleted rows disappear at once and are only removed on the server once the Undo window closes.
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());
  const toast = useToast();
  const products = useMemo(() => allProducts.filter(p => !hiddenIds.has(p.id)), [allProducts, hiddenIds]);
  const boxes = useMemo(() => allBoxes.filter(b => !hiddenIds.has(b.id)), [allBoxes, hiddenIds]);
  const [carriers, setCarriers] = useState<CarrierTariff[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Edit / New Modal State
  const [isProductModalOpen, setIsProductModalOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [isBoxModalOpen, setIsBoxModalOpen] = useState<boolean>(false);
  const [editingBox, setEditingBox] = useState<BoxType | null>(null);

  const [isCarrierModalOpen, setIsCarrierModalOpen] = useState<boolean>(false);
  const [editingCarrier, setEditingCarrier] = useState<CarrierTariff | null>(null);
  const [tierDraft, setTierDraft] = useState<CarrierTier[]>([]);
  useEffect(() => {
    setTierDraft(editingCarrier ? editingCarrier.tiers.map(t => ({ ...t })) : []);
  }, [editingCarrier]);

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
      color: formData.get('color') as string,
      compressible: formData.get('compressible') === 'on',
      compatibilityGroup: (formData.get('compatibilityGroup') as Product['compatibilityGroup']) || 'standard',
      ...(String(formData.get('maxLoadAboveKg') ?? '').trim() !== ''
        ? { maxLoadAboveKg: parseFloat(formData.get('maxLoadAboveKg') as string) }
        : {})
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

  const setHidden = (id: string, hidden: boolean) =>
    setHiddenIds(current => {
      const next = new Set(current);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });

  const deleteWithUndo = (id: string, label: string, remove: (id: string) => Promise<void>, failure: string) => {
    setHidden(id, true);
    toast({
      message: `${label} deleted`,
      actionLabel: 'Undo',
      onAction: () => setHidden(id, false),
      onExpire: async () => {
        try {
          await remove(id);
          await loadCatalog();
        } catch (err: unknown) {
          setHidden(id, false);
          setError(err instanceof Error ? err.message : failure);
        }
      }
    });
  };

  const handleDeleteProduct = (id: string) => {
    const product = allProducts.find(p => p.id === id);
    if (product) deleteWithUndo(id, product.sku, deleteProduct, 'Failed to delete product');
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
      active: formData.get('active') === 'on',
      containerType: (formData.get('containerType') as BoxType['containerType']) || 'box',
      ...(String(formData.get('maxThicknessCm') ?? '').trim() !== ''
        ? { maxThicknessCm: parseFloat(formData.get('maxThicknessCm') as string) }
        : {})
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

  const handleDeleteBox = (id: string) => {
    const box = allBoxes.find(b => b.id === id);
    if (box) deleteWithUndo(id, box.code, deleteBox, 'Failed to delete box');
  };

  const handleToggleBoxActive = async (box: BoxType) => {
    const setActive = (active: boolean) =>
      setBoxes(current => current.map(b => (b.id === box.id ? { ...b, active } : b)));
    setActive(!box.active);
    try {
      await updateBox(box.id, { active: !box.active });
    } catch (err: unknown) {
      setActive(box.active);
      setError(err instanceof Error ? err.message : 'Failed to toggle box status');
    }
  };

  const handleSaveCarrier = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingCarrier) return;
    const formData = new FormData(e.currentTarget);
    const fuelRaw = String(formData.get('fuelSurchargePct') || '').trim();
    const oversizeLenRaw = String(formData.get('oversizeLengthCm') || '').trim();
    const oversizeFeeRaw = String(formData.get('oversizeFeeEur') || '').trim();

    const girthLimitRaw = String(formData.get('maxLengthPlusGirthCm') || '').trim();
    const girthFeeRaw = String(formData.get('girthFeeEur') || '').trim();
    const updatedTiers = tierDraft
      .filter(t => Number.isFinite(t.maxBillableKg) && Number.isFinite(t.priceEur))
      .sort((a, b) => a.maxBillableKg - b.maxBillableKg);
    if (updatedTiers.length === 0) {
      setError('A carrier needs at least one weight tier.');
      return;
    }

    const payload: Partial<CarrierTariff> = {
      name: String(formData.get('name') || editingCarrier.name),
      dimDivisor: parseFloat(String(formData.get('dimDivisor') || editingCarrier.dimDivisor)),
      overweightPerKgEur: parseFloat(String(formData.get('overweightPerKgEur') || editingCarrier.overweightPerKgEur)),
      tiers: updatedTiers,
      ...(fuelRaw !== '' ? { fuelSurchargePct: parseFloat(fuelRaw) } : {}),
      ...(oversizeLenRaw !== '' ? { oversizeLengthCm: parseFloat(oversizeLenRaw) } : {}),
      ...(oversizeFeeRaw !== '' ? { oversizeFeeEur: parseFloat(oversizeFeeRaw) } : {}),
      ...(girthLimitRaw !== '' ? { maxLengthPlusGirthCm: parseFloat(girthLimitRaw) } : {}),
      ...(girthFeeRaw !== '' ? { girthFeeEur: parseFloat(girthFeeRaw) } : {})
    };

    try {
      await updateCarrier(editingCarrier.id, payload);
      setIsCarrierModalOpen(false);
      setEditingCarrier(null);
      loadCatalog();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save carrier tariff');
    }
  };

  const tabs = [
    { id: 'products' as const, label: 'Products', count: products.length, icon: Package },
    { id: 'boxes' as const, label: 'Carton fleet', count: boxes.length, icon: Box },
    { id: 'carriers' as const, label: 'Carrier tariffs', count: carriers.length, icon: Truck }
  ];
  const activeBoxes = boxes.filter(b => b.active).length;

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-h1 font-bold tracking-tight condensed">Catalog & tariffs</h1>
          <p className="text-small text-ink-3 mt-1 max-w-[62ch]">
            The SKUs, cartons and courier price tiers the packing engine works with. Changes apply to the next pack or audit.
          </p>
        </div>
        {activeTab === 'products' && (
          <button
            onClick={() => {
              setEditingProduct(null);
              setIsProductModalOpen(true);
            }}
            data-testid="add-sku"
            className="btn btn-primary self-start lg:self-auto"
          >
            <Plus className="w-4 h-4" /> Add SKU
          </button>
        )}
        {activeTab === 'boxes' && (
          <button
            onClick={() => {
              setEditingBox(null);
              setIsBoxModalOpen(true);
            }}
            className="btn btn-primary self-start lg:self-auto"
          >
            <Plus className="w-4 h-4" /> Add carton size
          </button>
        )}
      </header>

      <div className="overflow-x-auto scroll-thin -mx-3 px-3 sm:mx-0 sm:px-0">
        <div className="seg" role="tablist">
          {tabs.map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={activeTab === t.id}
                data-active={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                data-testid={`catalog-tab-${t.id}`}
                className="seg-item h-9 px-3.5 text-small"
              >
                <Icon className="w-4 h-4" />
                {t.label}
                <span className="tabular-nums text-ink-4 font-medium">{t.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="alert alert-bad" role="alert">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Catalog change didn't save</p>
            <p className="text-caption opacity-90">{error}. Check that the API server is running, then reload.</p>
          </div>
          <button onClick={loadCatalog} className="btn btn-secondary btn-sm shrink-0">
            Reload
          </button>
        </div>
      )}

      {isLoading && products.length === 0 && boxes.length === 0 ? (
        <div className="panel p-4 space-y-2" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i} className="skeleton h-10" />
          ))}
        </div>
      ) : (
        <>
          {/* Products */}
          {activeTab === 'products' && (
            <section className="panel overflow-hidden animate-fade-in">
              {products.length === 0 ? (
                <EmptyState
                  icon={<Package className="w-5 h-5" />}
                  title="No SKUs yet"
                  hint="Add products with their dimensions and handling rules so the engine can pack them."
                  action={
                    <button
                      onClick={() => {
                        setEditingProduct(null);
                        setIsProductModalOpen(true);
                      }}
                      className="btn btn-primary btn-sm"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add SKU
                    </button>
                  }
                />
              ) : (
                <div className="overflow-x-auto scroll-thin">
                  <table className="table min-w-[760px]">
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Product</th>
                        <th>Category</th>
                        <th>Dimensions (L × W × H)</th>
                        <th className="text-right">Weight</th>
                        <th>Handling</th>
                        <th className="text-right">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map(p => (
                        <tr key={p.id}>
                          <td className="whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 font-semibold text-ink condensed">
                              <Swatch color={p.color} size={12} />
                              {p.sku}
                            </span>
                          </td>
                          <td className="font-medium text-ink">{p.name}</td>
                          <td className="text-ink-3">{p.category}</td>
                          <td className="text-ink-2">
                            <Dim l={p.lengthCm} w={p.widthCm} h={p.heightCm} />
                          </td>
                          <td className="text-right text-ink-2 tabular-nums whitespace-nowrap">{p.weightKg} kg</td>
                          <td>
                            <div className="flex items-center gap-1.5">
                              {p.fragile && (
                                <span className="chip chip-warn">
                                  <ShieldAlert className="w-3 h-3" />
                                  Fragile
                                </span>
                              )}
                              {p.uprightOnly && (
                                <span className="chip chip-cobalt">
                                  <ArrowUpFromLine className="w-3 h-3" />
                                  Upright
                                </span>
                              )}
                              {!p.fragile && !p.uprightOnly && <span className="text-caption text-ink-4">Any orientation</span>}
                            </div>
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <button
                              onClick={() => {
                                setEditingProduct(p);
                                setIsProductModalOpen(true);
                              }}
                              className="icon-btn"
                              aria-label={`Edit ${p.name}`}
                              title="Edit"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(p.id)}
                              className="icon-btn hover:bg-bad-50 hover:text-bad-700"
                              aria-label={`Delete ${p.name}`}
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Boxes */}
          {activeTab === 'boxes' && (
            <section className="panel overflow-hidden animate-fade-in">
              <div className="px-4 py-3 border-b border-line text-caption text-ink-3">
                <span className="font-semibold text-ink tabular-nums">{activeBoxes}</span> of {boxes.length} carton sizes are used by the optimizer
              </div>
              {boxes.length === 0 ? (
                <EmptyState
                  icon={<Box className="w-5 h-5" />}
                  title="No carton sizes"
                  hint="Add at least one carton so orders can be packed."
                />
              ) : (
                <div className="overflow-x-auto scroll-thin">
                  <table className="table min-w-[780px]">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Name</th>
                        <th>Dimensions (L × W × H)</th>
                        <th className="text-right">Volume</th>
                        <th className="text-right">Max weight</th>
                        <th className="text-right">Carton cost</th>
                        <th>In use</th>
                        <th className="text-right">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {boxes.map(b => {
                        const volLiters = ((b.lengthCm * b.widthCm * b.heightCm) / 1000).toFixed(1);
                        return (
                          <tr key={b.id}>
                            <td className={b.active ? '' : 'opacity-55'}>
                              <span className="box-tag">{b.code}</span>
                            </td>
                            <td className={`font-medium text-ink ${b.active ? '' : 'opacity-55'}`}>{b.name}</td>
                            <td className={`text-ink-2 ${b.active ? '' : 'opacity-55'}`}>
                              <Dim l={b.lengthCm} w={b.widthCm} h={b.heightCm} />
                            </td>
                            <td className="text-right text-ink-3 tabular-nums">{volLiters} L</td>
                            <td className="text-right text-ink-2 tabular-nums">{b.maxWeightKg} kg</td>
                            <td className="text-right font-semibold text-ink tabular-nums">€{b.boxCostEur.toFixed(2)}</td>
                            <td>
                              <button
                                onClick={() => handleToggleBoxActive(b)}
                                data-testid={`box-toggle-${b.id}`}
                                role="switch"
                                aria-checked={b.active}
                                aria-label={`${b.code} used by optimizer`}
                                className="inline-flex items-center gap-2 cursor-pointer rounded-full"
                              >
                                <span className={`relative w-9 h-5 rounded-full transition-colors ${b.active ? 'bg-ok-500' : 'bg-line-strong'}`}>
                                  <span
                                    className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                                      b.active ? 'translate-x-4' : ''
                                    }`}
                                  />
                                </span>
                                <span className={`text-caption font-medium ${b.active ? 'text-ok-700' : 'text-ink-3'}`}>
                                  {b.active ? 'Active' : 'Off'}
                                </span>
                              </button>
                            </td>
                            <td className="text-right whitespace-nowrap">
                              <button
                                onClick={() => {
                                  setEditingBox(b);
                                  setIsBoxModalOpen(true);
                                }}
                                className="icon-btn"
                                aria-label={`Edit ${b.code}`}
                                title="Edit"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteBox(b.id)}
                                className="icon-btn hover:bg-bad-50 hover:text-bad-700"
                                aria-label={`Delete ${b.code}`}
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Carriers */}
          {activeTab === 'carriers' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-fade-in">
              {carriers.map(c => {
                const maxPrice = Math.max(...c.tiers.map(t => t.priceEur), 1);
                return (
                  <section key={c.id} className="panel">
                    <div className="panel-head items-start">
                      <div>
                        <h3 className="panel-title">
                          <Truck className="w-4 h-4 text-ink-3" />
                          {c.name}
                        </h3>
                        <p className="panel-meta mt-0.5">
                          DIM divisor {c.dimDivisor}
                          {c.fuelSurchargePct ? ` · Fuel +${c.fuelSurchargePct}%` : ''}
                          {c.oversizeLengthCm && c.oversizeFeeEur ? ` · >${c.oversizeLengthCm}cm +€${c.oversizeFeeEur}` : ''}
                          {c.maxLengthPlusGirthCm && c.girthFeeEur ? ` · L+girth >${c.maxLengthPlusGirthCm}cm +€${c.girthFeeEur}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="chip chip-neutral tabular-nums">Overweight €{c.overweightPerKgEur}/kg</span>
                        <button
                          onClick={() => {
                            setEditingCarrier(c);
                            setIsCarrierModalOpen(true);
                          }}
                          className="icon-btn"
                          aria-label={`Edit ${c.name}`}
                          title="Edit tariff & surcharges"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="grid grid-cols-[96px_1fr_64px] gap-x-3 text-micro text-ink-4 pb-1.5">
                        <span>Billable weight</span>
                        <span />
                        <span className="text-right">Price</span>
                      </div>
                      <ul className="space-y-0.5 max-h-60 overflow-y-auto scroll-thin">
                        {c.tiers.map((t, idx) => (
                          <li key={idx} className="grid grid-cols-[96px_1fr_64px] items-center gap-x-3 py-1">
                            <span className="text-caption text-ink-2 tabular-nums">up to {t.maxBillableKg} kg</span>
                            <span className="h-1.5 rounded-full bg-paper-2 overflow-hidden">
                              <span
                                className="block h-full rounded-full bg-cobalt-400"
                                style={{ width: `${(t.priceEur / maxPrice) * 100}%` }}
                              />
                            </span>
                            <span className="text-right text-small font-semibold text-ink tabular-nums">€{t.priceEur.toFixed(2)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Product create / edit */}
      <Modal
        open={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        icon={<Package className="w-4 h-4" />}
        title={editingProduct ? `Edit ${editingProduct.sku}` : 'Add SKU'}
        subtitle="Dimensions and handling rules decide how the engine orients and stacks this item."
        footer={
          <>
            <button type="button" onClick={() => setIsProductModalOpen(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="product-form" className="btn btn-primary">
              <Check className="w-4 h-4" /> Save SKU
            </button>
          </>
        }
      >
        <form id="product-form" onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="SKU">
              <input name="sku" defaultValue={editingProduct?.sku || ''} required className="input" autoFocus />
            </Field>
            <Field label="Category">
              <input name="category" defaultValue={editingProduct?.category || 'General'} required className="input" />
            </Field>
          </div>
          <Field label="Product name">
            <input name="name" defaultValue={editingProduct?.name || ''} required className="input" />
          </Field>

          <fieldset>
            <legend className="field-label">Dimensions (cm)</legend>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Length">
                <input name="lengthCm" type="number" step="0.1" min="1" defaultValue={editingProduct?.lengthCm || 15} required className="input tabular-nums" />
              </Field>
              <Field label="Width">
                <input name="widthCm" type="number" step="0.1" min="1" defaultValue={editingProduct?.widthCm || 10} required className="input tabular-nums" />
              </Field>
              <Field label="Height">
                <input name="heightCm" type="number" step="0.1" min="1" defaultValue={editingProduct?.heightCm || 8} required className="input tabular-nums" />
              </Field>
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Weight (kg)">
              <input name="weightKg" type="number" step="0.05" min="0.05" defaultValue={editingProduct?.weightKg || 0.5} required className="input tabular-nums" />
            </Field>
            <Field label="3D mesh color">
              <input name="color" type="color" defaultValue={editingProduct?.color || '#3b82f6'} className="input p-1 cursor-pointer" />
            </Field>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            <label className="flex items-start gap-2.5 p-3 rounded-ctl border border-line hover:border-line-strong cursor-pointer has-[:checked]:border-warn-500 has-[:checked]:bg-warn-50/50 transition-colors">
              <input name="fragile" type="checkbox" defaultChecked={editingProduct?.fragile || false} className="mt-0.5" />
              <span>
                <span className="block text-small font-medium text-ink">Fragile</span>
                <span className="block text-micro text-ink-3">Nothing heavy is stacked on top</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 p-3 rounded-ctl border border-line hover:border-line-strong cursor-pointer has-[:checked]:border-cobalt-400 has-[:checked]:bg-cobalt-50/50 transition-colors">
              <input name="uprightOnly" type="checkbox" defaultChecked={editingProduct?.uprightOnly || false} className="mt-0.5" />
              <span>
                <span className="block text-small font-medium text-ink">Upright only</span>
                <span className="block text-micro text-ink-3">Never tilted, e.g. bottles</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 p-3 rounded-ctl border border-line hover:border-line-strong cursor-pointer has-[:checked]:border-cobalt-400 has-[:checked]:bg-cobalt-50/50 transition-colors sm:col-span-2">
              <input name="compressible" type="checkbox" defaultChecked={editingProduct?.compressible || false} className="mt-0.5" />
              <span>
                <span className="block text-small font-medium text-ink">Compressible (soft goods)</span>
                <span className="block text-micro text-ink-3">Textiles that can be squashed into a poly mailer</span>
              </span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Max load on top (kg)">
              <input name="maxLoadAboveKg" type="number" step="0.1" min="0" defaultValue={editingProduct?.maxLoadAboveKg ?? ''} placeholder="Default" className="input tabular-nums" />
            </Field>
            <Field label="Compatibility group">
              <select name="compatibilityGroup" defaultValue={editingProduct?.compatibilityGroup ?? 'standard'} className="input">
                <option value="standard">Standard</option>
                <option value="food">Food</option>
                <option value="chemical">Chemical (never with food)</option>
                <option value="battery">Battery</option>
              </select>
            </Field>
          </div>
        </form>
      </Modal>

      {/* Box create / edit */}
      <Modal
        open={isBoxModalOpen}
        onClose={() => setIsBoxModalOpen(false)}
        icon={<Box className="w-4 h-4" />}
        title={editingBox ? `Edit ${editingBox.code}` : 'Add carton size'}
        subtitle="Inner dimensions, load limit and unit cost of one carton type."
        footer={
          <>
            <button type="button" onClick={() => setIsBoxModalOpen(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="box-form" className="btn btn-primary">
              <Check className="w-4 h-4" /> Save carton
            </button>
          </>
        }
      >
        <form id="box-form" onSubmit={handleSaveBox} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code">
              <input name="code" defaultValue={editingBox?.code || ''} required placeholder="BOX-CUSTOM" className="input" autoFocus />
            </Field>
            <Field label="Name">
              <input name="name" defaultValue={editingBox?.name || ''} required placeholder="Custom carton" className="input" />
            </Field>
          </div>

          <fieldset>
            <legend className="field-label">Inner dimensions (cm)</legend>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Length">
                <input name="lengthCm" type="number" step="0.5" min="5" defaultValue={editingBox?.lengthCm || 32} required className="input tabular-nums" />
              </Field>
              <Field label="Width">
                <input name="widthCm" type="number" step="0.5" min="5" defaultValue={editingBox?.widthCm || 24} required className="input tabular-nums" />
              </Field>
              <Field label="Height">
                <input name="heightCm" type="number" step="0.5" min="5" defaultValue={editingBox?.heightCm || 18} required className="input tabular-nums" />
              </Field>
            </div>
          </fieldset>

          <div className="grid grid-cols-3 gap-3">
            <Field label="Max weight (kg)">
              <input name="maxWeightKg" type="number" step="1" min="1" defaultValue={editingBox?.maxWeightKg || 15} required className="input tabular-nums" />
            </Field>
            <Field label="Carton cost (€)">
              <input name="boxCostEur" type="number" step="0.01" min="0" defaultValue={editingBox?.boxCostEur || 0.85} required className="input tabular-nums" />
            </Field>
            <Field label="Tare (kg)">
              <input name="cardboardWeightKg" type="number" step="0.01" min="0" defaultValue={editingBox?.cardboardWeightKg || 0.28} required className="input tabular-nums" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Container type">
              <select name="containerType" defaultValue={editingBox?.containerType ?? 'box'} data-testid="box-container-type" className="input">
                <option value="box">Rigid carton</option>
                <option value="mailer">Poly mailer</option>
              </select>
            </Field>
            <Field label="Max thickness (cm, mailers)">
              <input name="maxThicknessCm" type="number" step="0.5" min="0.5" defaultValue={editingBox?.maxThicknessCm ?? ''} className="input tabular-nums" />
            </Field>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-ctl border border-line hover:border-line-strong cursor-pointer has-[:checked]:border-ok-500 has-[:checked]:bg-ok-50/50 transition-colors">
            <input name="active" type="checkbox" defaultChecked={editingBox?.active ?? true} className="mt-0.5" />
            <span>
              <span className="block text-small font-medium text-ink">Active</span>
              <span className="block text-micro text-ink-3">Included when the optimizer chooses a carton</span>
            </span>
          </label>
        </form>
      </Modal>

      {/* Edit Carrier Tariff Modal */}
      <Modal
        open={isCarrierModalOpen}
        onClose={() => setIsCarrierModalOpen(false)}
        icon={<Truck className="w-4 h-4" />}
        title={editingCarrier ? `Edit ${editingCarrier.name}` : 'Edit carrier tariff'}
        subtitle="Configure DIM divisor, fuel surcharge, oversize penalty and weight tiers."
        footer={
          <>
            <button type="button" onClick={() => setIsCarrierModalOpen(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="carrier-form" className="btn btn-primary">
              <Check className="w-4 h-4" /> Save tariff
            </button>
          </>
        }
      >
        {editingCarrier && (
          <form id="carrier-form" onSubmit={handleSaveCarrier} className="space-y-4">
            <Field label="Carrier name">
              <input name="name" defaultValue={editingCarrier.name} required className="input" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="DIM divisor">
                <input name="dimDivisor" type="number" step="100" min="1000" defaultValue={editingCarrier.dimDivisor} required className="input tabular-nums" />
              </Field>
              <Field label="Overweight (€/kg)">
                <input name="overweightPerKgEur" type="number" step="0.1" min="0" defaultValue={editingCarrier.overweightPerKgEur} required className="input tabular-nums" />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Fuel surcharge (%)">
                <input name="fuelSurchargePct" type="number" step="0.5" min="0" defaultValue={editingCarrier.fuelSurchargePct ?? 0} className="input tabular-nums" />
              </Field>
              <Field label="Oversize side (cm)">
                <input name="oversizeLengthCm" type="number" step="1" min="10" defaultValue={editingCarrier.oversizeLengthCm ?? 120} className="input tabular-nums" />
              </Field>
              <Field label="Oversize fee (€)">
                <input name="oversizeFeeEur" type="number" step="0.5" min="0" defaultValue={editingCarrier.oversizeFeeEur ?? 0} className="input tabular-nums" />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Max L+Girth (cm)">
                <input name="maxLengthPlusGirthCm" type="number" step="1" min="10" defaultValue={editingCarrier.maxLengthPlusGirthCm ?? ''} data-testid="carrier-girth-limit" className="input tabular-nums" />
              </Field>
              <Field label="Girth fee (€)">
                <input name="girthFeeEur" type="number" step="0.5" min="0" defaultValue={editingCarrier.girthFeeEur ?? ''} data-testid="carrier-girth-fee" className="input tabular-nums" />
              </Field>
            </div>
            <fieldset>
              <legend className="field-label">Weight tiers (kg → €)</legend>
              <div className="space-y-1.5 max-h-40 overflow-y-auto scroll-thin pr-1">
                {tierDraft.map((t, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                    <input
                      aria-label={`Tier ${idx + 1} up to kg`}
                      type="number" step="0.5" min="0.5" value={t.maxBillableKg} required className="input tabular-nums"
                      onChange={e => setTierDraft(draft => draft.map((d, i) => (i === idx ? { ...d, maxBillableKg: parseFloat(e.target.value) } : d)))}
                    />
                    <input
                      aria-label={`Tier ${idx + 1} price`}
                      type="number" step="0.1" min="0" value={t.priceEur} required className="input tabular-nums"
                      onChange={e => setTierDraft(draft => draft.map((d, i) => (i === idx ? { ...d, priceEur: parseFloat(e.target.value) } : d)))}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove tier ${idx + 1}`}
                      disabled={tierDraft.length <= 1}
                      onClick={() => setTierDraft(draft => draft.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-2"
                data-testid="add-tier"
                onClick={() =>
                  setTierDraft(draft => {
                    const last = draft[draft.length - 1];
                    return [...draft, { maxBillableKg: (last?.maxBillableKg ?? 0) + 5, priceEur: last?.priceEur ?? 0 }];
                  })
                }
              >
                <Plus className="w-4 h-4" />
                Add tier
              </button>
            </fieldset>
          </form>
        )}
      </Modal>
    </div>
  );
};
