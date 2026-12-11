"use client";

import React, { useEffect, useState } from "react";
import { vitrinaService, FinishedProduct, ProductLocationStatus } from "@/services/vitrina";
import { recipesService, Recipe } from "@/services/recipes";
import { inventoryService, Store as InventoryStore, Supply } from "@/services/inventory";
import { productionService, ProductionBatchRecord } from "@/services/production";
import PackagePresentationModal from "@/components/PackagePresentationModal";
import { getRecipeAvailableStock, isSemiElaboratedRecipe } from "@/lib/recipePresentations";
import {
  AlertCircle, CheckCircle2, X, Home, Store, ShoppingBag,
  TrendingDown, Edit2, PackageSearch, Save, Trash2, Clock, Package, Gift
} from "lucide-react";

export default function VitrinaPage() {
  const [products, setProducts] = useState<FinishedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Side Panel State
  const [selectedProduct, setSelectedProduct] = useState<FinishedProduct | null>(null);
  const [editStatus, setEditStatus] = useState<ProductLocationStatus>('CASA');
  const [editPriceType, setEditPriceType] = useState<'RETAIL' | 'WHOLESALE' | null>(null);
  const [editPrice, setEditPrice] = useState<string>('');
  const [editQuantity, setEditQuantity] = useState<string>('');
  const [editAmountPaid, setEditAmountPaid] = useState<string>('');
  const [editAmountPending, setEditAmountPending] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Quick Package Modal State
  const [semiRecipes, setSemiRecipes] = useState<Recipe[]>([]);
  const [batches, setBatches] = useState<ProductionBatchRecord[]>([]);
  const [stores, setStores] = useState<InventoryStore[]>([]);
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [packageRecipe, setPackageRecipe] = useState<Recipe | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [data, recipesData, batchesData, storesData, suppliesData] = await Promise.all([
        vitrinaService.getFinishedProducts(),
        recipesService.getRecipes().catch(() => []),
        productionService.getBatches().catch(() => []),
        inventoryService.getStores().catch(() => []),
        inventoryService.getSupplies().catch(() => []),
      ]);
      setProducts(data);
      setSemiRecipes(recipesData.filter((r) => isSemiElaboratedRecipe(r)));
      setBatches(batchesData);
      setStores(storesData);
      setSupplies(suppliesData);
    } catch (error: any) {
      showError(error.message || "Error al cargar la vitrina");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(null), 4000);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount || 0);
  };

  const formatDate = (isoString: string) => {
    if (!isoString) return 'N/A';
    return new Date(isoString).toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const calculateAge = (product: FinishedProduct) => {
    const now = new Date();

    if (product.location === 'CASA') {
      const created = new Date(product.createdAt);
      const diffTime = Math.abs(now.getTime() - created.getTime());
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays > 5) {
        return (
          <div className="flex flex-col">
            <span className="text-amber-600 font-bold text-xs">{diffDays} días (Lento)</span>
            <span className="text-[9px] text-amber-500/80 font-semibold uppercase">Rotación recomendada</span>
          </div>
        );
      }
      return <span className="text-stone-500 font-semibold text-xs">{diffDays} días</span>;

    } else if (product.location === 'LOCAL') {
      const moved = product.movedToLocalAt ? new Date(product.movedToLocalAt) : new Date();
      const diffTime = Math.abs(now.getTime() - moved.getTime());
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays > 7) {
        return (
          <div className="flex flex-col">
            <span className="text-red-600 font-bold text-xs">{diffDays} días en consigna</span>
            <span className="text-[9px] text-red-500 font-black uppercase flex items-center gap-1">
              <AlertCircle size={10} /> Toca revisar/retirar
            </span>
          </div>
        );
      }
      return <span className="text-stone-500 font-semibold text-xs">{diffDays} días en consigna</span>;

    } else {
      const soldDate = product.soldAt || product.updatedAt;
      return (
        <div className="flex flex-col">
          <span className="text-stone-400 font-bold text-xs uppercase text-[10px]">Cerrado el</span>
          <span className="text-stone-600 font-bold text-xs">{formatDate(soldDate)}</span>
        </div>
      );
    }
  };

  const openPanel = (product: FinishedProduct) => {
    setSelectedProduct(product);
    setEditStatus(product.location || 'CASA');
    setEditPriceType((product.priceType as 'RETAIL' | 'WHOLESALE') || null);
    setEditPrice(product.price?.toString() || '0');
    setEditQuantity(product.quantity?.toString() || '0');
    setEditAmountPaid(product.amountPaid?.toString() || '0');
    setEditAmountPending(product.amountPending?.toString() || '0');
  };

  const closePanel = () => {
    setSelectedProduct(null);
  };

  const handlePriceTypeSwitch = (newType: 'RETAIL' | 'WHOLESALE') => {
    setEditPriceType(newType);
    if (!selectedProduct?.presentation) return;

    const targetPrice =
      newType === 'WHOLESALE'
        ? Number(selectedProduct.presentation.wholesalePrice || 0)
        : Number(selectedProduct.presentation.retailPrice || 0);

    setEditPrice(targetPrice.toFixed(2));
    if (editStatus === 'VENDIDO') {
      const qty = editQuantity ? Number(editQuantity) : Number(selectedProduct.quantity);
      setEditAmountPaid((qty * targetPrice).toFixed(2));
      setEditAmountPending('0');
    }
  };

  const handleStatusChange = (newStatus: ProductLocationStatus) => {
    setEditStatus(newStatus);
    if (!selectedProduct) return;

    if (newStatus === 'VENDIDO') {
      const qty = editQuantity ? Number(editQuantity) : Number(selectedProduct.quantity);
      const totalCost = qty * Number(editPrice || 0);
      setEditAmountPaid(totalCost.toFixed(2));
      setEditAmountPending('0');
    } else if (newStatus === 'DEGUSTACION' || newStatus === 'MERMA') {
      setEditPrice('0');
      setEditAmountPaid('0');
      setEditAmountPending('0');
    } else if (editPrice === '0' && selectedProduct.presentation) {
      const restoredPrice =
        editPriceType === 'WHOLESALE'
          ? Number(selectedProduct.presentation.wholesalePrice || 0)
          : Number(selectedProduct.presentation.retailPrice || 0);
      setEditPrice(restoredPrice.toFixed(2));
    }
  };

  const handleSave = async () => {
    if (!selectedProduct) return;

    if (editStatus === 'LOCAL') {
      if (editAmountPaid === '' || editAmountPending === '') {
        showError("Para enviar a LOCAL debes registrar Monto Abonado y Monto Pendiente.");
        return;
      }
    }

    const isNonRevenue = editStatus === 'DEGUSTACION' || editStatus === 'MERMA';

    setIsSubmitting(true);
    try {
      await vitrinaService.updateProduct(selectedProduct.id, {
        location: editStatus,
        priceType: editPriceType ?? undefined,
        price: editStatus === 'DEGUSTACION' ? 0 : Number(editPrice),
        quantity: Number(editQuantity),
        amountPaid: isNonRevenue ? 0 : Number(editAmountPaid),
        amountPending: isNonRevenue ? 0 : Number(editAmountPending),
      } as any);
      showSuccess("Producto actualizado con éxito");
      closePanel();
      fetchData();
    } catch (error: any) {
      showError(error.message || "Error al actualizar producto");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedProduct) return;
    if (!confirm("¿Estás seguro de eliminar este lote de la vitrina? El inventario de ingredientes NO se devolverá automáticamente.")) return;

    setIsSubmitting(true);
    try {
      await vitrinaService.deleteProduct(selectedProduct.id);
      showSuccess("Lote eliminado con éxito");
      closePanel();
      fetchData();
    } catch (error: any) {
      showError(error.message || "Error al eliminar lote");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadge = (location: string) => {
    switch (location) {
      case 'CASA':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-stone-100 text-stone-600 rounded-full border border-stone-200"><Home size={12} /> Casa</span>;
      case 'LOCAL':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-amber-100 text-amber-800 rounded-full border border-amber-200"><Store size={12} /> Local</span>;
      case 'VENDIDO':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-emerald-100 text-emerald-800 rounded-full border border-emerald-200"><ShoppingBag size={12} /> Vendido</span>;
      case 'DEGUSTACION':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-purple-100 text-purple-800 rounded-full border border-purple-200"><Gift size={12} /> Degustación</span>;
      case 'MERMA':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-red-100 text-red-800 rounded-full border border-red-200"><TrendingDown size={12} /> Merma</span>;
      default:
        return <span className="inline-flex items-center px-2.5 py-1 text-xs font-bold bg-stone-100 text-stone-600 rounded-full">{location}</span>;
    }
  };

  const semiWithStock = semiRecipes.filter((r) => getRecipeAvailableStock(r, batches) > 0);

  const getPriceTypeBadge = (priceType?: string) => {
    if (priceType === 'RETAIL') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-stone-100 text-stone-600 border border-stone-200">
          Detal
        </span>
      );
    }
    if (priceType === 'WHOLESALE') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-blue-50 text-blue-700 border border-blue-200">
          Mayor
        </span>
      );
    }
    return null;
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-stone-50">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-stone-800 pb-20 relative font-sans">
      {/* TOASTS */}
      <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-50 flex flex-col gap-2 w-full max-w-md px-4 pointer-events-none">
        {successMsg && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center gap-3 shadow-2xl animate-in slide-in-from-top-4 fade-in pointer-events-auto">
            <CheckCircle2 size={20} className="shrink-0 text-emerald-600" />
            <span className="font-bold text-sm tracking-tight">{successMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-3 shadow-2xl animate-in slide-in-from-top-4 fade-in pointer-events-auto">
            <AlertCircle size={20} className="shrink-0 text-red-600" />
            <span className="font-bold text-sm tracking-tight">{errorMsg}</span>
          </div>
        )}
      </div>

      {/* HEADER */}
      <header className="bg-white border-b border-stone-200/60 sticky top-0 z-20 shadow-sm backdrop-blur-md bg-white/80">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-black text-stone-900 tracking-tight flex items-center gap-3">
              <Store className="text-amber-700" size={28} />
              Vitrina & Consignación
            </h1>
            <p className="text-sm text-stone-500 font-medium mt-1 ml-10">Control de productos terminados, puntos de venta, degustaciones y mermas.</p>
          </div>
          {semiWithStock.length > 0 && (
            <div className="flex items-center gap-2">
              {semiWithStock.length === 1 ? (
                <button
                  type="button"
                  onClick={() => setPackageRecipe(semiWithStock[0])}
                  className="flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors"
                >
                  <Package size={15} />
                  Envasar {semiWithStock[0].name}
                </button>
              ) : (
                <select
                  value=""
                  onChange={(e) => {
                    const found = semiWithStock.find((r) => String(r.id) === e.target.value);
                    if (found) setPackageRecipe(found);
                  }}
                  className="px-4 py-2.5 bg-amber-600 text-white text-xs font-bold rounded-xl shadow-sm outline-none cursor-pointer"
                >
                  <option value="" disabled>
                    + Envasar Semielaborado ({semiWithStock.length})
                  </option>
                  {semiWithStock.map((r) => (
                    <option key={r.id} value={String(r.id)} className="bg-white text-stone-800">
                      {r.name} ({getRecipeAvailableStock(r, batches).toLocaleString()} {r.yieldUnit || 'ml'})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-7xl mx-auto px-6 mt-8">
        <div className="bg-white rounded-3xl border border-stone-200/70 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-stone-50/50 border-b border-stone-200/70">
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-stone-400">Producto Terminado</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-stone-400 text-right">Cant. Restante</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-stone-400 text-right">Precio Ref.</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-stone-400">Ubicación / Estado</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-stone-400">Antigüedad</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-stone-400 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {products.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-stone-400">
                      <PackageSearch size={40} className="mx-auto mb-3 opacity-30" />
                      <p className="font-medium text-sm">No hay productos terminados en vitrina.</p>
                    </td>
                  </tr>
                ) : (
                  products.map((p) => {
                    const presentationName = p.presentationName || p.presentation?.name;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => openPanel(p)}
                        className="hover:bg-amber-50/30 transition-colors cursor-pointer group"
                      >
                        <td className="py-4 px-6 align-middle">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-stone-800 text-sm group-hover:text-amber-800 transition-colors">
                              {p.recipe?.name || p.productionBatch?.recipe?.name || 'Producto'}
                            </p>
                            {p.location !== 'DEGUSTACION' && getPriceTypeBadge(p.priceType)}
                          </div>
                          {presentationName && (
                            <p className="text-xs font-semibold text-amber-800 mt-0.5">
                              {presentationName}
                            </p>
                          )}
                          <p className="text-xs text-stone-400 font-medium mt-0.5">ID #{p.id || '-'}</p>
                        </td>
                        <td className="py-4 px-6 align-middle text-right">
                          <span className="text-base font-black text-stone-700">{p.quantity}</span>
                          <span className="text-xs text-stone-400 font-bold ml-1">uds</span>
                        </td>
                        <td className="py-4 px-6 align-middle text-right">
                          <span className="font-semibold text-stone-600 text-sm">{formatCurrency(Number(p.price || 0))}</span>
                        </td>
                        <td className="py-4 px-6 align-middle">
                          <div className="flex flex-col items-start gap-1">
                            {getStatusBadge(p.location || 'CASA')}
                            {p.location === 'LOCAL' && p.store?.name && (
                              <span className="text-[11px] font-semibold text-stone-500 pl-1">
                                {p.store.name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-6 align-middle">
                          <div className="flex items-center gap-2">
                            {p.location !== 'VENDIDO' && p.location !== 'MERMA' && p.location !== 'DEGUSTACION' && <Clock size={14} className="text-stone-300" />}
                            {calculateAge(p)}
                          </div>
                        </td>
                        <td className="py-4 px-6 align-middle text-right">
                          <button className="p-2 text-stone-400 group-hover:text-amber-600 group-hover:bg-amber-100/50 rounded-xl transition-all">
                            <Edit2 size={16} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* OVERLAY PANEL */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-stone-900/20 backdrop-blur-sm transition-opacity" onClick={closePanel} />
          <div className="relative w-full max-w-md bg-[#FDFBF7] shadow-2xl h-full flex flex-col border-l border-stone-200/60 animate-in slide-in-from-right">

            {/* PANEL HEADER */}
            <div className="px-6 py-5 border-b border-stone-200/60 bg-white flex items-center justify-between">
              <div>
                <h3 className="font-black text-lg text-stone-800 tracking-tight">Editar Producto</h3>
                <p className="text-xs text-stone-500 font-medium">ID #{selectedProduct.id} • Creado: {formatDate(selectedProduct.createdAt)}</p>
              </div>
              <button onClick={closePanel} className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>

            {/* PANEL BODY */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">

              {/* Resumen Lote */}
              <div className="bg-white p-5 rounded-2xl border border-stone-200/60 shadow-sm space-y-3">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-stone-400 mb-2">Datos del Lote</h4>
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold text-stone-600">Receta:</span>
                  <span className="text-sm font-bold text-stone-900">{selectedProduct.recipe?.name || selectedProduct.productionBatch?.recipe?.name || 'N/A'}</span>
                </div>
                {(selectedProduct.presentationName || selectedProduct.presentation?.name) && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold text-stone-600">Presentación:</span>
                    <span className="text-sm font-bold text-amber-800">
                      {selectedProduct.presentationName || selectedProduct.presentation?.name}
                    </span>
                  </div>
                )}
                {selectedProduct.store?.name && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold text-stone-600">Tienda:</span>
                    <span className="text-sm font-bold text-stone-900">{selectedProduct.store.name}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold text-stone-600">Restante actual:</span>
                  <span className="text-sm font-bold text-amber-700">{selectedProduct.quantity} uds</span>
                </div>
              </div>

              {/* Selector Rápido Lista de Precios (Detal / Mayor) */}
              {selectedProduct.presentation && editStatus !== 'DEGUSTACION' && editStatus !== 'MERMA' && (
                <div>
                  <label className="block text-xs font-black uppercase tracking-widest text-stone-400 mb-2">Lista de Precio</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handlePriceTypeSwitch('RETAIL')}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all flex flex-col items-center ${editPriceType === 'RETAIL'
                          ? 'bg-stone-900 text-white border-stone-900 shadow-sm'
                          : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
                        }`}
                    >
                      <span>DETAL</span>
                      <span className="text-[11px] opacity-80 mt-0.5">
                        {formatCurrency(Number(selectedProduct.presentation.retailPrice || 0))}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePriceTypeSwitch('WHOLESALE')}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all flex flex-col items-center ${editPriceType === 'WHOLESALE'
                          ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                          : 'bg-white text-stone-600 border-stone-200 hover:border-blue-300'
                        }`}
                    >
                      <span>MAYORISTA</span>
                      <span className="text-[11px] opacity-80 mt-0.5">
                        {formatCurrency(Number(selectedProduct.presentation.wholesalePrice || 0))}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Controles */}
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-stone-600 mb-1.5">Cantidad a Mover</label>
                    <input
                      type="number" step="any" min="0" max={selectedProduct.quantity}
                      value={editQuantity}
                      onChange={(e) => {
                        setEditQuantity(e.target.value);
                        if (editStatus === 'VENDIDO') {
                          const totalCost = Number(e.target.value) * Number(editPrice || 0);
                          setEditAmountPaid(totalCost.toFixed(2));
                          setEditAmountPending('0');
                        }
                      }}
                      className="w-full px-4 py-3 bg-white border border-stone-200 rounded-xl text-sm font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-600 mb-1.5">Precio de Venta ($)</label>
                    <input
                      type="number" step="any"
                      disabled={editStatus === 'DEGUSTACION' || editStatus === 'MERMA'}
                      value={editPrice}
                      onChange={(e) => {
                        setEditPrice(e.target.value);
                        if (editStatus === 'VENDIDO') {
                          const qty = editQuantity ? Number(editQuantity) : Number(selectedProduct.quantity);
                          const totalCost = qty * Number(e.target.value || 0);
                          setEditAmountPaid(totalCost.toFixed(2));
                          setEditAmountPending('0');
                        }
                      }}
                      className="w-full px-4 py-3 bg-white border border-stone-200 rounded-xl text-sm font-bold text-stone-800 disabled:bg-stone-100 disabled:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-widest text-stone-400 mb-3">Ubicación / Estado</label>
                  <div className="grid grid-cols-2 gap-3">
                    {(['CASA', 'LOCAL', 'VENDIDO', 'DEGUSTACION', 'MERMA'] as ProductLocationStatus[]).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => handleStatusChange(status)}
                        className={`py-3 px-4 rounded-xl font-bold text-xs transition-all border ${status === 'DEGUSTACION' ? 'col-span-2' : ''
                          } ${editStatus === status
                            ? status === 'DEGUSTACION'
                              ? 'bg-purple-700 text-white border-purple-700 shadow-md shadow-purple-700/20'
                              : 'bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-600/20'
                            : 'bg-white text-stone-600 border-stone-200 hover:border-amber-300 hover:bg-amber-50'
                          }`}
                      >
                        {status === 'DEGUSTACION' ? 'OBSEQUIO / DEGUSTACIÓN ($0)' : status}
                      </button>
                    ))}
                  </div>
                  {editStatus === 'DEGUSTACION' && (
                    <p className="text-xs text-purple-700 font-semibold bg-purple-50 border border-purple-200 p-2.5 rounded-xl mt-2.5">
                      Se registrará como inversión promocional ($0 ingreso) sin afectar las métricas de merma por daño.
                    </p>
                  )}
                </div>

                {/* Dinámicos basados en estado */}
                <div className={`transition-all duration-300 overflow-hidden ${editStatus === 'LOCAL' || editStatus === 'VENDIDO' ? 'opacity-100 max-h-96' : 'opacity-0 max-h-0'}`}>
                  <div className="bg-white p-5 rounded-2xl border border-stone-200/60 shadow-sm space-y-4">
                    <h4 className="text-[10px] font-black uppercase tracking-widest text-stone-400 mb-2">Control Financiero</h4>

                    <div>
                      <label className="block text-xs font-bold text-stone-600 mb-1.5">Monto Abonado ($)</label>
                      <input
                        type="number" step="any"
                        value={editAmountPaid}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditAmountPaid(val);
                          const qty = editQuantity ? Number(editQuantity) : Number(selectedProduct.quantity);
                          const totalCost = qty * Number(editPrice || 0);
                          const pending = totalCost - Number(val || 0);
                          setEditAmountPending(pending > 0 ? pending.toFixed(2) : '0');
                        }}
                        className="w-full px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                        placeholder="0.00"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-stone-600 mb-1.5">Monto Pendiente ($)</label>
                      <input
                        type="number" step="any"
                        value={editAmountPending}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditAmountPending(val);
                          const qty = editQuantity ? Number(editQuantity) : Number(selectedProduct.quantity);
                          const totalCost = qty * Number(editPrice || 0);
                          const paid = totalCost - Number(val || 0);
                          setEditAmountPaid(paid > 0 ? paid.toFixed(2) : '0');
                        }}
                        className="w-full px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                        placeholder="0.00"
                      />
                    </div>

                    {editStatus === 'VENDIDO' && (
                      <p className="text-xs text-emerald-600 font-bold bg-emerald-50 p-2 rounded-lg text-center mt-2">
                        Se ha autocompletado el cobro total según el precio de referencia.
                      </p>
                    )}
                  </div>
                </div>

              </div>
            </div>

            {/* PANEL FOOTER */}
            <div className="p-6 border-t border-stone-200/60 bg-white space-y-3">
              <button
                onClick={handleSave}
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-stone-900 hover:bg-stone-800 text-white font-black rounded-xl shadow-lg shadow-stone-900/20 disabled:opacity-70 transition-all"
              >
                {isSubmitting ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <Save size={18} />
                    Guardar Cambios
                  </>
                )}
              </button>
              <button
                onClick={handleDelete}
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-xl transition-all"
              >
                <Trash2 size={18} />
                Eliminar Lote
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Package Presentation Modal */}
      <PackagePresentationModal
        recipe={packageRecipe}
        availableStock={packageRecipe ? getRecipeAvailableStock(packageRecipe, batches) : 0}
        stores={stores}
        supplies={supplies}
        onClose={() => setPackageRecipe(null)}
        onSuccess={fetchData}
      />
    </div>
  );
}