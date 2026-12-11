"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { recipesService, Recipe } from "@/services/recipes";
import { inventoryService, Store, Supply } from "@/services/inventory";
import { productionService, ProductionBatchRecord } from "@/services/production";
import PackagePresentationModal from "@/components/PackagePresentationModal";
import {
  formatCurrency,
  getPresentationMetrics,
  getRecipeAvailableStock,
  isSemiElaboratedRecipe,
} from "@/lib/recipePresentations";
import {
  ChefHat,
  Plus,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Play,
  X,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Store as StoreIcon,
  Edit2,
  Trash2,
  Copy,
  Package,
  Layers,
} from "lucide-react";

export default function RecipesPage() {
  const router = useRouter();

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [batches, setBatches] = useState<ProductionBatchRecord[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);

  // Accordion state
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());

  // Production Side Panel State
  const [productionRecipe, setProductionRecipe] = useState<Recipe | null>(null);
  const [quantity, setQuantity] = useState<string>("");
  const [realQuantity, setRealQuantity] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Package Presentation Modal State
  const [packageModalRecipe, setPackageModalRecipe] = useState<Recipe | null>(null);

  const fetchData = async () => {
    try {
      const [recipesData, suppliesData, storesData, batchesData] = await Promise.all([
        recipesService.getRecipes().catch(() => []),
        inventoryService.getSupplies().catch(() => []),
        inventoryService.getStores().catch(() => []),
        productionService.getBatches().catch(() => []),
      ]);
      setRecipes(recipesData);
      setSupplies(suppliesData);
      setStores(storesData);
      setBatches(batchesData);

      setExpandedCategories((prev) => {
        if (prev.size > 0) return prev;
        return new Set(recipesData.map((r) => r.category || "Sin Categoría"));
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingInit(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("metric_token");
    if (!token) {
      router.push("/login");
      return;
    }
    fetchData();
  }, [router]);

  const toggleCategory = (category: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(category)) {
      newExpanded.delete(category);
    } else {
      newExpanded.add(category);
    }
    setExpandedCategories(newExpanded);
  };

  const openProductionPanel = (recipe: Recipe) => {
    setProductionRecipe(recipe);
    setQuantity(recipe.portions.toString());
    setRealQuantity("");
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const closeProductionPanel = () => {
    setProductionRecipe(null);
  };

  const handleProductionExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productionRecipe || !quantity || Number(quantity) <= 0) {
      setErrorMsg("Debes ingresar una cantidad teórica válida para escalar la receta.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await productionService.executeProduction({
        recipeId: Number(productionRecipe.id),
        quantity: Number(quantity),
        ...(realQuantity && Number(realQuantity) > 0
          ? { realQuantity: Number(realQuantity) }
          : {}),
      });

      setSuccessMsg(
        `¡Éxito! Produjiste ${realQuantity || quantity} unidades de ${
          productionRecipe.name
        }. El inventario se ha actualizado.`
      );

      await fetchData();

      setTimeout(() => {
        closeProductionPanel();
      }, 2200);
    } catch (err: unknown) {
      let msg = "Ocurrió un error al procesar la producción en cocina.";
      if (err instanceof Error) {
        msg = err.message;

        const stockMatch = msg.match(/Stock insuficiente para el insumo ID (\d+)/i);
        if (stockMatch && stockMatch[1]) {
          const supplyId = Number(stockMatch[1]);
          const foundSupply = supplies.find((s) => Number(s.id) === supplyId);
          const supplyName = foundSupply
            ? foundSupply.name
            : `Insumo Desconocido (ID ${supplyId})`;
          msg = `❌ Producción Detenida: No hay suficiente stock de ${supplyName} (Necesitas revisar tus lotes o registrar una nueva compra).`;
        }
      }
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteRecipe = async (id: string | number) => {
    if (
      !confirm(
        "¿Estás seguro de que deseas eliminar esta receta? Esta acción no se puede deshacer."
      )
    )
      return;
    try {
      await recipesService.deleteRecipe(id);
      fetchData();
    } catch (err) {
      console.error(err);
      alert("Error al eliminar la receta.");
    }
  };

  const handleDuplicateRecipe = async (recipe: Recipe) => {
    const newName = prompt(
      "Ingresa el nombre para la receta duplicada:",
      `${recipe.name} (Copia)`
    );
    if (!newName || !newName.trim()) return;

    try {
      const validIngredients = (recipe.ingredients || []).map((ing) => ({
        supplyId: Number(ing.supply?.id || ing.supplyId),
        quantity: Number(ing.quantity),
        unit: ing.unit,
      }));

      const isSemi = isSemiElaboratedRecipe(recipe);

      await recipesService.createRecipe({
        name: newName.trim(),
        description: recipe.description || "Copia duplicada",
        portions: Number(recipe.portions),
        ingredients: validIngredients,
        category: recipe.category || "Sin Categoría",
        isIntermediate: isSemi,
        ...(isSemi && recipe.associatedSupplyId
          ? { associatedSupplyId: Number(recipe.associatedSupplyId) }
          : {}),
        ...(isSemi && recipe.yieldQuantity
          ? {
              yieldQuantity: Number(recipe.yieldQuantity),
              yieldUnit: recipe.yieldUnit || "ml",
            }
          : {}),
        ...(isSemi && recipe.presentations && recipe.presentations.length > 0
          ? {
              presentations: recipe.presentations.map((p) => ({
                name: p.name,
                baseQuantityRequired: Number(p.baseQuantityRequired),
                retailPrice: Number(p.retailPrice) || 0,
                wholesalePrice: Number(p.wholesalePrice) || 0,
                isPromotional: Boolean(p.isPromotional),
                packagingItems: (p.packagingItems || []).map((item) => ({
                  supplyId: Number(item.supply?.id || item.supplyId),
                  quantity: Number(item.quantity),
                  unit: item.unit,
                })),
              })),
            }
          : {}),
      });

      alert("Receta duplicada con éxito.");
      fetchData();
    } catch (err: unknown) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Error al duplicar la receta.");
    }
  };

  if (loadingInit) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center p-8 bg-stone-50">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const semiElaboratedWithStock = recipes.filter(
    (r) => isSemiElaboratedRecipe(r) && getRecipeAvailableStock(r, batches) > 0
  );

  const groupedRecipes = recipes.reduce((acc, recipe) => {
    const cat = recipe.category || "Sin Categoría";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(recipe);
    return acc;
  }, {} as Record<string, Recipe[]>);

  const categoryKeys = Object.keys(groupedRecipes).sort((a, b) => {
    if (a === "Sin Categoría") return 1;
    if (b === "Sin Categoría") return -1;
    return a.localeCompare(b);
  });

  return (
    <div className="min-h-screen bg-stone-50 text-stone-800 pb-20 relative">
      {/* HEADER */}
      <div className="bg-white border-b border-stone-200 sticky top-0 z-20 shadow-sm">
        <div className="max-w-[1400px] mx-auto px-6 py-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-2xl font-black text-stone-800 tracking-tight">
              Recetas & Costos
            </h1>
            <p className="text-sm text-stone-500">
              Diseña tus fórmulas, presentaciones de venta y controla márgenes.
            </p>
          </div>
          <div className="flex items-center gap-3 w-full md:w-auto">
            <Link
              href="/recipes/new"
              className="flex-1 md:flex-none justify-center flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-all shadow-sm shadow-amber-600/20"
            >
              <Plus size={16} />
              Nueva Receta
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-6 mt-8 space-y-8">
        {/* Semielaborados con Stock Disponible para Envasar */}
        {semiElaboratedWithStock.length > 0 && (
          <div className="bg-white rounded-2xl border border-amber-200/80 shadow-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Layers size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-black text-stone-800 uppercase tracking-wide">
                    Semielaborados con Saldo Disponible para Envasar
                  </h2>
                  <p className="text-xs text-stone-500">
                    Lotes en reposo listos para envasar en sus presentaciones y enviar a Vitrina.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {semiElaboratedWithStock.map((semi) => {
                const stock = getRecipeAvailableStock(semi, batches);
                const unit = semi.yieldUnit || "ml";
                const presCount = semi.presentations?.length || 0;

                return (
                  <div
                    key={semi.id}
                    className="p-4 rounded-xl border border-stone-200 bg-stone-50/60 flex items-center justify-between gap-3 hover:border-amber-300 transition-colors"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/recipes/${semi.id}`}
                        className="font-bold text-stone-800 hover:text-amber-700 text-sm truncate block"
                      >
                        {semi.name}
                      </Link>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-black bg-blue-50 text-blue-700 border border-blue-200">
                          {stock.toLocaleString()} {unit} disp.
                        </span>
                        <span className="text-[11px] text-stone-400 font-medium">
                          {presCount} {presCount === 1 ? "presentación" : "presentaciones"}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPackageModalRecipe(semi)}
                      className="shrink-0 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                    >
                      <Package size={14} />
                      Envasar Presentación
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {recipes.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-stone-200 rounded-2xl bg-white/50 py-20">
            <ChefHat size={48} className="text-stone-300 mb-4" />
            <h3 className="text-lg font-medium text-stone-700 mb-1">Sin recetas</h3>
            <p className="text-stone-500 text-sm mb-6">
              Aún no has estandarizado ninguna receta en Metric.
            </p>
            <Link
              href="/recipes/new"
              className="flex items-center gap-2 px-4 py-2 bg-amber-100 text-amber-800 rounded-lg hover:bg-amber-200 transition-colors text-sm font-medium"
            >
              Crear primera receta
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {categoryKeys.map((category) => {
              const isExpanded = expandedCategories.has(category);
              const items = groupedRecipes[category];

              const totalReplacementCostCategory = items.reduce(
                (sum, r) => sum + (r.costSummary?.totalReplacementCost || 0),
                0
              );

              return (
                <div
                  key={category}
                  className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden"
                >
                  <button
                    onClick={() => toggleCategory(category)}
                    className="w-full flex items-center justify-between p-5 bg-stone-50/50 hover:bg-stone-100/50 transition-colors border-b border-stone-100 outline-none"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-white border border-stone-200 flex items-center justify-center text-stone-400 shadow-sm">
                        <FolderOpen size={16} />
                      </div>
                      <h2 className="text-lg font-bold text-stone-800">{category}</h2>
                      <span className="bg-stone-200 text-stone-600 text-xs font-bold px-2 py-0.5 rounded-full">
                        {items.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right hidden sm:block">
                        <p className="text-[10px] uppercase font-bold text-stone-400">
                          Costo Repuesto Cat.
                        </p>
                        <p className="text-sm font-bold text-amber-800">
                          {formatCurrency(totalReplacementCostCategory)}
                        </p>
                      </div>
                      {isExpanded ? (
                        <ChevronUp size={20} className="text-stone-400" />
                      ) : (
                        <ChevronDown size={20} className="text-stone-400" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b border-stone-100 text-[10px] uppercase tracking-widest text-stone-400 bg-white">
                            <th className="p-4 pl-6 font-semibold">Receta</th>
                            <th className="p-4 font-semibold">Tipo</th>
                            <th className="p-4 font-semibold text-right">Rendimiento</th>
                            <th className="p-4 font-semibold text-right">
                              Costo Repuesto Lote
                            </th>
                            <th className="p-4 font-semibold text-right">
                              Costo x Porción
                            </th>
                            <th className="p-4 pr-6 font-semibold text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-50">
                          {items.map((recipe) => {
                            const costRep =
                              recipe.costSummary?.totalReplacementCost || 0;
                            const costUnit =
                              recipe.portions > 0 ? costRep / recipe.portions : 0;
                            const isSemi = isSemiElaboratedRecipe(recipe);
                            const availableStock = isSemi
                              ? getRecipeAvailableStock(recipe, batches)
                              : 0;
                            const presentations = recipe.presentations || [];

                            return (
                              <React.Fragment key={recipe.id}>
                                <tr className="hover:bg-amber-50/30 transition-colors group">
                                  <td className="p-4 pl-6">
                                    <Link
                                      href={`/recipes/${recipe.id}`}
                                      className="font-bold text-stone-800 group-hover:text-amber-700 transition-colors"
                                    >
                                      {recipe.name}
                                    </Link>
                                    {isSemi && availableStock > 0 && (
                                      <div className="mt-1">
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                          Saldo: {availableStock.toLocaleString()}{" "}
                                          {recipe.yieldUnit || "ml"}
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-4">
                                    {isSemi ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">
                                        Semielaborado 🔄
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                                        Final 🏪
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-4 text-right text-stone-600 font-semibold text-sm">
                                    {isSemi && recipe.yieldQuantity ? (
                                      <div>
                                        <span>
                                          {Number(recipe.yieldQuantity).toLocaleString()}{" "}
                                          {recipe.yieldUnit || "ml"}
                                        </span>
                                        <span className="block text-[11px] text-stone-400 font-normal">
                                          ({recipe.portions} tanda)
                                        </span>
                                      </div>
                                    ) : (
                                      `${recipe.portions} porciones`
                                    )}
                                  </td>
                                  <td className="p-4 text-right text-stone-600 font-semibold text-sm">
                                    {formatCurrency(costRep)}
                                  </td>
                                  <td className="p-4 text-right font-black text-amber-800 text-base">
                                    {isSemi && Number(recipe.yieldQuantity) > 0
                                      ? `${formatCurrency(
                                          costRep / Number(recipe.yieldQuantity)
                                        )} / ${recipe.yieldUnit || "ml"}`
                                      : formatCurrency(costUnit)}
                                  </td>
                                  <td className="p-4 pr-6 text-right">
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        onClick={() => openProductionPanel(recipe)}
                                        className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition-all shadow-sm flex items-center gap-1"
                                      >
                                        <Play size={12} /> Producir
                                      </button>
                                      {isSemi && availableStock > 0 && (
                                        <button
                                          onClick={() => setPackageModalRecipe(recipe)}
                                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-all shadow-sm flex items-center gap-1"
                                        >
                                          <Package size={12} /> Envasar Presentación
                                        </button>
                                      )}
                                      <button
                                        onClick={() => handleDuplicateRecipe(recipe)}
                                        title="Duplicar receta"
                                        className="p-2 text-stone-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors inline-block"
                                      >
                                        <Copy size={16} />
                                      </button>
                                      <Link
                                        href={`/recipes/edit/${recipe.id}`}
                                        className="p-2 text-stone-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors inline-block"
                                      >
                                        <Edit2 size={16} />
                                      </Link>
                                      <button
                                        onClick={() => handleDeleteRecipe(recipe.id)}
                                        className="p-2 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                      >
                                        <Trash2 size={16} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>

                                {/* Presentations sub-row */}
                                {isSemi && presentations.length > 0 && (
                                  <tr className="bg-stone-50/60">
                                    <td colSpan={6} className="px-6 py-3">
                                      <div className="flex flex-wrap gap-2.5">
                                        {presentations.map((pres, pIdx) => {
                                          const metrics = getPresentationMetrics(
                                            pres,
                                            recipe
                                          );
                                          return (
                                            <div
                                              key={pres.id ?? pIdx}
                                              className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-xl bg-white border border-stone-200/80 text-xs shadow-2xs"
                                            >
                                              <div className="flex items-center gap-1.5">
                                                <span className="font-bold text-stone-800">
                                                  {pres.name}
                                                </span>
                                                {pres.isPromotional && (
                                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-purple-100 text-purple-700">
                                                    Muestra
                                                  </span>
                                                )}
                                              </div>
                                              <span className="text-stone-300">|</span>
                                              <span className="text-stone-600">
                                                Rend:{" "}
                                                <strong className="text-stone-800">
                                                  {metrics.estimatedYield !== null
                                                    ? `${metrics.estimatedYield} uds`
                                                    : "—"}
                                                </strong>
                                              </span>
                                              <span className="text-stone-600">
                                                Costo Unit:{" "}
                                                <strong className="text-amber-700">
                                                  {metrics.unitCost !== null
                                                    ? formatCurrency(metrics.unitCost)
                                                    : "—"}
                                                </strong>
                                              </span>
                                              <span className="text-stone-600">
                                                Detal:{" "}
                                                <strong className="text-stone-800">
                                                  {formatCurrency(
                                                    Number(pres.retailPrice || 0)
                                                  )}
                                                </strong>
                                                {metrics.retail.marginPercent !== null && (
                                                  <span className="ml-1 text-emerald-600 font-bold">
                                                    (
                                                    {metrics.retail.marginPercent.toFixed(
                                                      1
                                                    )}
                                                    %)
                                                  </span>
                                                )}
                                              </span>
                                              <span className="text-stone-600">
                                                Mayor:{" "}
                                                <strong className="text-stone-800">
                                                  {formatCurrency(
                                                    Number(pres.wholesalePrice || 0)
                                                  )}
                                                </strong>
                                                {metrics.wholesale.marginPercent !==
                                                  null && (
                                                  <span className="ml-1 text-blue-600 font-bold">
                                                    (
                                                    {metrics.wholesale.marginPercent.toFixed(
                                                      1
                                                    )}
                                                    %)
                                                  </span>
                                                )}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Slide-over Production Panel */}
        {productionRecipe && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="absolute inset-0 bg-stone-900/40 backdrop-blur-sm transition-opacity"
              onClick={closeProductionPanel}
            ></div>

            <div className="relative w-full max-w-md bg-stone-50 h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-300">
              <div className="flex justify-between items-center px-6 py-5 bg-white border-b border-stone-200">
                <h2 className="text-xl font-bold text-stone-800 flex items-center gap-2">
                  <ChefHat className="text-amber-600" size={24} />
                  Cocinar Receta
                </h2>
                <button
                  onClick={closeProductionPanel}
                  className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                {/* Recipe Context Card */}
                <div className="bg-stone-900 text-stone-100 rounded-xl p-5 shadow-lg relative overflow-hidden mb-8">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/10 rounded-full blur-2xl transform translate-x-8 -translate-y-8 pointer-events-none"></div>
                  <h3 className="text-lg font-bold text-white mb-4 relative z-10">
                    {productionRecipe.name}
                  </h3>

                  <div className="grid grid-cols-2 gap-4 border-b border-stone-800 pb-4 mb-4 relative z-10">
                    <div>
                      <p className="text-[10px] uppercase tracking-widest text-stone-500 mb-1 font-bold">
                        Rendimiento Base
                      </p>
                      <p className="font-medium text-stone-300">
                        {isSemiElaboratedRecipe(productionRecipe) &&
                        productionRecipe.yieldQuantity
                          ? `${Number(
                              productionRecipe.yieldQuantity
                            ).toLocaleString()} ${
                              productionRecipe.yieldUnit || "ml"
                            } (${productionRecipe.portions} tanda)`
                          : `${productionRecipe.portions} uds`}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-widest text-stone-500 mb-1 font-bold">
                        Destino
                      </p>
                      {isSemiElaboratedRecipe(productionRecipe) ? (
                        <p className="font-medium text-blue-400 flex items-center gap-1">
                          <RefreshCw size={12} /> Lote Semielaborado
                        </p>
                      ) : (
                        <p className="font-medium text-emerald-400 flex items-center gap-1">
                          <StoreIcon size={12} /> Vitrina
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-stone-400 relative z-10 leading-relaxed">
                    Al producir, Metric descontará del inventario todos los insumos usando el método FIFO.
                  </p>
                </div>

                {successMsg && (
                  <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl flex items-center gap-3 shadow-sm animate-in fade-in slide-in-from-top-2">
                    <CheckCircle2 size={20} className="shrink-0" />
                    <span className="font-medium text-sm">{successMsg}</span>
                  </div>
                )}

                {errorMsg && (
                  <div
                    className={`mb-6 p-4 border rounded-xl flex items-start gap-3 shadow-sm animate-in fade-in slide-in-from-top-2 ${
                      errorMsg.startsWith("❌")
                        ? "bg-gradient-to-r from-red-50 to-amber-50 border-red-300 text-red-800 shadow-red-100"
                        : "bg-red-50 border-red-200 text-red-700"
                    }`}
                  >
                    <AlertCircle size={20} className="shrink-0 mt-0.5" />
                    <span className="font-medium text-sm leading-relaxed">
                      {errorMsg}
                    </span>
                  </div>
                )}

                <form
                  id="production-form"
                  onSubmit={handleProductionExecute}
                  className="space-y-6"
                >
                  <div>
                    <label className="block text-sm font-semibold text-stone-800 mb-1">
                      Escalar Receta (Base teórica a procesar)
                    </label>
                    <p className="text-xs text-stone-500 mb-3">
                      Modifica este valor si vas a preparar el doble o la mitad de la receta original. Los insumos se descontarán proporcionalmente.
                    </p>
                    <input
                      type="number"
                      required
                      min="0.1"
                      step="0.1"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full px-4 py-3 border border-stone-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none text-stone-800 bg-white font-medium"
                    />
                  </div>

                  <div className="bg-amber-50/50 border border-amber-200/60 rounded-xl p-4">
                    <label className="block text-sm font-semibold text-amber-900 mb-1">
                      Rendimiento Real Obtenido (Merma)
                    </label>
                    <p className="text-xs text-amber-700/80 mb-3 leading-relaxed">
                      A veces cocinas para sacar {quantity || productionRecipe.portions} pero la realidad te da otro número. Ingresa cuánto obtuviste{" "}
                      <span className="font-bold">realmente</span>. Si lo dejas vacío, asumiremos que lograste{" "}
                      {quantity || productionRecipe.portions} exactos.
                    </p>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={realQuantity}
                      onChange={(e) => setRealQuantity(e.target.value)}
                      placeholder={`Ej. ${Number(quantity) * 0.95}`}
                      className="w-full px-4 py-3 border border-amber-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none text-stone-800 bg-white placeholder:text-stone-300 font-medium"
                    />
                  </div>
                </form>
              </div>

              <div className="p-6 bg-white border-t border-stone-200">
                <button
                  type="submit"
                  form="production-form"
                  disabled={isSubmitting || !!successMsg}
                  className="w-full flex justify-center items-center gap-2 px-6 py-4 rounded-xl font-bold text-white transition-all shadow-md group disabled:opacity-50 disabled:cursor-not-allowed bg-stone-900 hover:bg-stone-800 focus:ring-4 focus:ring-stone-200"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Ejecutando en cocina...
                    </>
                  ) : successMsg ? (
                    <>
                      <CheckCircle2 size={20} />
                      ¡Producción Completada!
                    </>
                  ) : (
                    <>
                      <Play
                        size={20}
                        className="group-hover:scale-110 transition-transform"
                      />
                      Ejecutar Producción
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Package Presentation Modal */}
        <PackagePresentationModal
          recipe={packageModalRecipe}
          availableStock={
            packageModalRecipe
              ? getRecipeAvailableStock(packageModalRecipe, batches)
              : 0
          }
          stores={stores}
          supplies={supplies}
          onClose={() => setPackageModalRecipe(null)}
          onSuccess={fetchData}
        />
      </div>
    </div>
  );
}
