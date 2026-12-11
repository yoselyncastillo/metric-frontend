"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Recipe } from "@/services/recipes";
import { Store, Supply } from "@/services/inventory";
import {
  productionService,
  PackagingPriceType,
  PackagingDestination,
} from "@/services/production";
import { formatCurrency } from "@/lib/recipePresentations";
import {
  Package,
  X,
  AlertCircle,
  CheckCircle2,
  Home,
  Store as StoreIcon,
  Tag,
  ArrowRight,
} from "lucide-react";

interface PackagePresentationModalProps {
  recipe: Recipe | null;
  availableStock: number;
  stores: Store[];
  supplies: Supply[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

export default function PackagePresentationModal({
  recipe,
  availableStock,
  stores,
  supplies,
  onClose,
  onSuccess,
}: PackagePresentationModalProps) {
  const presentations = recipe?.presentations || [];
  const yieldUnit = recipe?.yieldUnit || "ml";

  const [presentationId, setPresentationId] = useState<string>("");
  const [quantity, setQuantity] = useState<string>("1");
  const [priceType, setPriceType] = useState<PackagingPriceType>("RETAIL");
  const [destination, setDestination] = useState<PackagingDestination>("CASA");
  const [storeId, setStoreId] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (recipe) {
      const firstId = recipe.presentations?.[0]?.id;
      setPresentationId(firstId !== undefined ? String(firstId) : "");
      setQuantity("1");
      setPriceType("RETAIL");
      setDestination("CASA");
      setStoreId(stores[0]?.id !== undefined ? String(stores[0].id) : "");
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [recipe, stores]);

  if (!recipe) return null;

  const selectedPresentation = presentations.find(
    (p) => String(p.id) === String(presentationId)
  );
  const baseReq = Number(selectedPresentation?.baseQuantityRequired || 0);
  const qtyNum = Number(quantity) || 0;
  const totalBaseConsumed = baseReq * qtyNum;
  const maxPossibleUnits = baseReq > 0 ? Math.floor(availableStock / baseReq) : 0;
  const exceedsStock = totalBaseConsumed > availableStock + 0.0001;
  const usagePercent =
    availableStock > 0 ? Math.min(100, (totalBaseConsumed / availableStock) * 100) : 100;

  const activePrice =
    priceType === "RETAIL"
      ? Number(selectedPresentation?.retailPrice || 0)
      : Number(selectedPresentation?.wholesalePrice || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPresentation || !presentationId) {
      setErrorMsg("Selecciona una presentación válida.");
      return;
    }
    if (qtyNum <= 0) {
      setErrorMsg("Ingresa una cantidad válida de unidades a envasar.");
      return;
    }
    if (exceedsStock) {
      setErrorMsg(
        `El consumo (${totalBaseConsumed.toLocaleString()} ${yieldUnit}) supera el stock disponible (${availableStock.toLocaleString()} ${yieldUnit}).`
      );
      return;
    }
    if (destination === "LOCAL" && !storeId) {
      setErrorMsg("Selecciona la tienda/local de destino.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await productionService.packagePresentation({
        presentationId: Number(presentationId),
        quantity: qtyNum,
        priceType,
        destination,
        ...(destination === "LOCAL" && storeId ? { storeId: Number(storeId) } : {}),
      });

      setSuccessMsg(
        `¡Envasado exitoso! Se enviaron ${qtyNum} uds de "${selectedPresentation.name}" a ${
          destination === "CASA" ? "Casa" : "Local"
        } en Vitrina.`
      );
      await onSuccess();
    } catch (err: unknown) {
      let msg = "Ocurrió un error al envasar la presentación.";
      if (err instanceof Error) {
        msg = err.message;
        const stockMatch = msg.match(/Stock insuficiente para el insumo ID (\d+)/i);
        if (stockMatch && stockMatch[1]) {
          const supplyId = Number(stockMatch[1]);
          const foundSupply = supplies.find((s) => Number(s.id) === supplyId);
          const supplyName = foundSupply
            ? foundSupply.name
            : `Insumo Desconocido (ID ${supplyId})`;
          msg = `No hay suficiente stock de empaque/insumo: ${supplyName}.`;
        }
      }
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-stone-900/50 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-lg bg-stone-50 rounded-3xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 fade-in duration-200">
        {/* Header */}
        <div className="flex justify-between items-center px-6 py-5 bg-white border-b border-stone-200">
          <div>
            <h2 className="text-lg font-black text-stone-800 flex items-center gap-2">
              <Package className="text-amber-600" size={22} />
              Envasar Presentación
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Base: <span className="font-bold text-stone-700">{recipe.name}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-xl transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Available Stock Banner */}
          <div className="bg-stone-900 text-stone-100 rounded-2xl p-4 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                Semielaborado Disponible
              </p>
              <p className="text-2xl font-black text-white mt-0.5">
                {availableStock.toLocaleString()} <span className="text-sm font-bold text-amber-400">{yieldUnit}</span>
              </p>
            </div>
            {selectedPresentation && baseReq > 0 && (
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                  Máximo Envasable
                </p>
                <p className="text-lg font-bold text-emerald-400 mt-0.5">
                  {maxPossibleUnits} uds
                </p>
              </div>
            )}
          </div>

          {successMsg && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl space-y-2 shadow-sm">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 size={20} className="shrink-0 text-emerald-600 mt-0.5" />
                <span className="font-semibold text-sm">{successMsg}</span>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Link
                  href="/vitrina"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors"
                >
                  Ir a Vitrina & Consignación
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl flex items-start gap-2.5 shadow-sm">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span className="font-medium text-sm">{errorMsg}</span>
            </div>
          )}

          {presentations.length === 0 ? (
            <div className="p-6 bg-amber-50 border border-amber-200 rounded-2xl text-center space-y-2">
              <p className="text-sm font-bold text-amber-900">
                Esta receta aún no tiene presentaciones configuradas
              </p>
              <p className="text-xs text-amber-700">
                Edita la receta para agregar sus presentaciones de venta antes de envasar.
              </p>
              <Link
                href={`/recipes/edit/${recipe.id}`}
                className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 bg-amber-600 text-white text-xs font-bold rounded-xl hover:bg-amber-700 transition-colors"
              >
                Configurar Presentaciones
              </Link>
            </div>
          ) : (
            <form id="package-presentation-form" onSubmit={handleSubmit} className="space-y-5">
              {/* Presentación */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                  Presentación a Envasar
                </label>
                <select
                  required
                  value={presentationId}
                  onChange={(e) => setPresentationId(e.target.value)}
                  className="w-full px-4 py-3 border border-stone-200 rounded-xl bg-white text-stone-800 font-semibold text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                >
                  <option value="" disabled>
                    Seleccionar presentación...
                  </option>
                  {presentations.map((p) => (
                    <option key={p.id ?? p.name} value={String(p.id ?? "")}>
                      {p.name} ({p.baseQuantityRequired} {yieldUnit}/ud)
                      {p.isPromotional ? " • Muestra" : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Cantidad + Live consumption */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-stone-500">
                    Unidades a Envasar
                  </label>
                  {maxPossibleUnits > 0 && (
                    <button
                      type="button"
                      onClick={() => setQuantity(String(maxPossibleUnits))}
                      className="text-[11px] font-bold text-amber-700 hover:text-amber-800 bg-amber-100 hover:bg-amber-200 px-2 py-0.5 rounded-md transition-colors"
                    >
                      Usar máx ({maxPossibleUnits})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  required
                  min="1"
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-4 py-3 border border-stone-200 rounded-xl bg-white text-stone-800 font-bold text-base focus:ring-2 focus:ring-amber-500 outline-none"
                />

                {/* Live Base Consumption Meter */}
                {selectedPresentation && (
                  <div
                    className={`mt-3 p-3.5 rounded-xl border ${
                      exceedsStock
                        ? "bg-red-50 border-red-200"
                        : "bg-white border-stone-200"
                    }`}
                  >
                    <div className="flex justify-between items-center text-xs mb-2">
                      <span className="font-semibold text-stone-600">
                        Consumo de semielaborado:
                      </span>
                      <span
                        className={`font-black ${
                          exceedsStock ? "text-red-600" : "text-stone-900"
                        }`}
                      >
                        {totalBaseConsumed.toLocaleString()} /{" "}
                        {availableStock.toLocaleString()} {yieldUnit}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${
                          exceedsStock ? "bg-red-500" : "bg-amber-500"
                        }`}
                        style={{ width: `${usagePercent}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-stone-500 mt-1.5">
                      {exceedsStock
                        ? `Excede el saldo disponible por ${(totalBaseConsumed - availableStock).toLocaleString()} ${yieldUnit}.`
                        : `Saldo restante después de envasar: ${(availableStock - totalBaseConsumed).toLocaleString()} ${yieldUnit}`}
                    </p>
                  </div>
                )}
              </div>

              {/* Tipo de Precio */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                  Tipo de Precio
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPriceType("RETAIL")}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      priceType === "RETAIL"
                        ? "bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-600/20"
                        : "bg-white text-stone-700 border-stone-200 hover:border-amber-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider">
                        Detal (RETAIL)
                      </span>
                      <Tag size={14} />
                    </div>
                    <p
                      className={`text-base font-black mt-1 ${
                        priceType === "RETAIL" ? "text-white" : "text-stone-900"
                      }`}
                    >
                      {formatCurrency(Number(selectedPresentation?.retailPrice || 0))}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPriceType("WHOLESALE")}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      priceType === "WHOLESALE"
                        ? "bg-stone-900 text-white border-stone-900 shadow-md"
                        : "bg-white text-stone-700 border-stone-200 hover:border-stone-400"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider">
                        Mayorista (WHOLESALE)
                      </span>
                      <Tag size={14} />
                    </div>
                    <p
                      className={`text-base font-black mt-1 ${
                        priceType === "WHOLESALE" ? "text-white" : "text-stone-900"
                      }`}
                    >
                      {formatCurrency(Number(selectedPresentation?.wholesalePrice || 0))}
                    </p>
                  </button>
                </div>
                {qtyNum > 0 && selectedPresentation && (
                  <p className="text-xs text-stone-500 mt-2 text-right">
                    Valor total en Vitrina:{" "}
                    <strong className="text-stone-800">
                      {formatCurrency(activePrice * qtyNum)}
                    </strong>
                  </p>
                )}
              </div>

              {/* Destino */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                  Destino en Vitrina
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDestination("CASA")}
                    className={`py-3 px-4 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                      destination === "CASA"
                        ? "bg-stone-900 text-white border-stone-900 shadow-sm"
                        : "bg-white text-stone-600 border-stone-200 hover:bg-stone-50"
                    }`}
                  >
                    <Home size={16} />
                    CASA
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestination("LOCAL")}
                    className={`py-3 px-4 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                      destination === "LOCAL"
                        ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                        : "bg-white text-stone-600 border-stone-200 hover:bg-amber-50"
                    }`}
                  >
                    <StoreIcon size={16} />
                    LOCAL (Tienda)
                  </button>
                </div>

                {destination === "LOCAL" && (
                  <div className="mt-3 animate-in fade-in slide-in-from-top-1">
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Seleccionar Tienda / Punto de Venta
                    </label>
                    <select
                      required
                      value={storeId}
                      onChange={(e) => setStoreId(e.target.value)}
                      className="w-full px-4 py-2.5 border border-amber-200 rounded-xl bg-white text-stone-800 text-sm font-semibold focus:ring-2 focus:ring-amber-500 outline-none"
                    >
                      <option value="" disabled>
                        Seleccionar tienda...
                      </option>
                      {stores.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    {stores.length === 0 && (
                      <p className="text-xs text-amber-700 mt-1">
                        No hay tiendas registradas. Puedes crearlas en Inventario &rarr; Tiendas.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        {presentations.length > 0 && (
          <div className="px-6 py-4 bg-white border-t border-stone-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold text-stone-600 hover:bg-stone-100 rounded-xl transition-colors"
            >
              {successMsg ? "Cerrar" : "Cancelar"}
            </button>
            <button
              type="submit"
              form="package-presentation-form"
              disabled={isSubmitting || exceedsStock || !presentationId || qtyNum <= 0}
              className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold rounded-xl shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Envasando...
                </>
              ) : (
                <>
                  <Package size={16} />
                  Confirmar Envasado
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
