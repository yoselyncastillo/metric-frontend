"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  recipesService,
  CreateRecipeDto,
  CreateRecipeIngredientDto,
  PreviewCostsResult,
  Recipe,
} from "@/services/recipes";
import { inventoryService, Supply } from "@/services/inventory";
import { formatCurrency, isSemiElaboratedRecipe } from "@/lib/recipePresentations";
import {
  ArrowLeft,
  Calculator,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Plus,
  Save,
  Info,
  Package,
  Layers,
  Tag,
} from "lucide-react";

interface PackagingItemForm {
  supplyId: number;
  quantity: number;
  unit: string;
}

interface PresentationForm {
  name: string;
  baseQuantityRequired: string;
  retailPrice: string;
  wholesalePrice: string;
  isPromotional: boolean;
  packagingItems: PackagingItemForm[];
}

interface RecipeFormProps {
  mode: "create" | "edit";
  recipeId?: string;
}

const DEFAULT_YIELD_UNITS = ["ml", "g", "l", "kg", "unidades", "porciones"];

const createEmptyPresentation = (): PresentationForm => ({
  name: "",
  baseQuantityRequired: "",
  retailPrice: "0",
  wholesalePrice: "0",
  isPromotional: false,
  packagingItems: [],
});

export default function RecipeForm({ mode, recipeId }: RecipeFormProps) {
  const router = useRouter();

  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);

  // Basic Info State
  const [name, setName] = useState("");
  const [description, setDescription] = useState("Sin descripción");
  const [portions, setPortions] = useState("1");
  const [category, setCategory] = useState("");
  const [isNewCatCustom, setIsNewCatCustom] = useState(false);

  // Semielaborado / Intermediate State
  const [isIntermediate, setIsIntermediate] = useState(false);
  const [associatedSupplyId, setAssociatedSupplyId] = useState("");
  const [yieldQuantity, setYieldQuantity] = useState("");
  const [yieldUnit, setYieldUnit] = useState("ml");
  const [presentations, setPresentations] = useState<PresentationForm[]>([]);

  // Ingredients State
  const [ingredients, setIngredients] = useState<CreateRecipeIngredientDto[]>(
    mode === "create" ? [{ supplyId: 0, quantity: 1, unit: "" }] : []
  );

  // Cost Simulation State
  const [previewCosts, setPreviewCosts] = useState<PreviewCostsResult | null>(null);
  const [packagingCosts, setPackagingCosts] = useState<Record<number, number>>({});
  const [isDirty, setIsDirty] = useState(mode === "create");
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const existingCategories = useMemo(
    () => Array.from(new Set(recipes.map((r) => r.category).filter(Boolean) as string[])),
    [recipes]
  );

  const { packagingSupplies, otherSupplies } = useMemo(() => {
    const pkg: Supply[] = [];
    const other: Supply[] = [];
    supplies.forEach((s) => {
      const cat = (s.category || "").toLowerCase();
      if (cat.includes("empaque") || cat.includes("desechable") || cat.includes("descartable") || cat.includes("envase")) {
        pkg.push(s);
      } else {
        other.push(s);
      }
    });
    return { packagingSupplies: pkg, otherSupplies: other };
  }, [supplies]);

  const yieldUnitOptions = useMemo(() => {
    if (yieldUnit && !DEFAULT_YIELD_UNITS.includes(yieldUnit)) {
      return [yieldUnit, ...DEFAULT_YIELD_UNITS];
    }
    return DEFAULT_YIELD_UNITS;
  }, [yieldUnit]);

  useEffect(() => {
    const token = localStorage.getItem("metric_token");
    if (!token) {
      router.push("/login");
      return;
    }

    const loadData = async () => {
      try {
        if (mode === "edit" && recipeId) {
          const [suppliesData, recipeData, recipesData] = await Promise.all([
            inventoryService.getSupplies(),
            recipesService.getRecipeById(recipeId),
            recipesService.getRecipes().catch(() => []),
          ]);

          setSupplies(suppliesData);
          setRecipes(recipesData);

          setName(recipeData.name);
          setDescription(recipeData.description || "Sin descripción");
          setPortions(recipeData.portions.toString());
          setCategory(recipeData.category || "");
          const semi = isSemiElaboratedRecipe(recipeData);
          setIsIntermediate(semi);
          setAssociatedSupplyId(
            recipeData.associatedSupply?.id?.toString() ||
              recipeData.associatedSupplyId?.toString() ||
              ""
          );
          setYieldQuantity(
            recipeData.yieldQuantity !== undefined && recipeData.yieldQuantity !== null
              ? recipeData.yieldQuantity.toString()
              : ""
          );
          setYieldUnit(recipeData.yieldUnit || "ml");

          const mappedPresentations: PresentationForm[] = (recipeData.presentations || []).map(
            (p) => ({
              name: p.name || "",
              baseQuantityRequired:
                p.baseQuantityRequired !== undefined && p.baseQuantityRequired !== null
                  ? p.baseQuantityRequired.toString()
                  : "",
              retailPrice:
                p.retailPrice !== undefined && p.retailPrice !== null
                  ? p.retailPrice.toString()
                  : "0",
              wholesalePrice:
                p.wholesalePrice !== undefined && p.wholesalePrice !== null
                  ? p.wholesalePrice.toString()
                  : "0",
              isPromotional: Boolean(p.isPromotional),
              packagingItems: (p.packagingItems || []).map((item) => ({
                supplyId: Number(item.supply?.id || item.supplyId),
                quantity: Number(item.quantity),
                unit: item.unit,
              })),
            })
          );
          setPresentations(mappedPresentations);

          const mappedIngredients = (recipeData.ingredients || []).map((ing) => ({
            supplyId: Number(ing.supply?.id || ing.supplyId),
            quantity: Number(ing.quantity),
            unit: ing.unit,
          }));
          setIngredients(mappedIngredients);

          if (mappedIngredients.length > 0) {
            const pkgCostsMap: Record<number, number> = {};
            const [mainResult] = await Promise.all([
              recipesService.estimateCost(mappedIngredients),
              ...mappedPresentations.map(async (pres, idx) => {
                const validPkg = pres.packagingItems.filter(
                  (it) => it.supplyId > 0 && it.quantity > 0 && it.unit !== ""
                );
                if (validPkg.length > 0) {
                  try {
                    const res = await recipesService.estimateCost(validPkg);
                    pkgCostsMap[idx] = res.totals.totalReplacementCost;
                  } catch {
                    pkgCostsMap[idx] = 0;
                  }
                } else {
                  pkgCostsMap[idx] = 0;
                }
              }),
            ]);
            setPreviewCosts(mainResult);
            setPackagingCosts(pkgCostsMap);
          }
        } else {
          const [suppliesData, recipesData] = await Promise.all([
            inventoryService.getSupplies(),
            recipesService.getRecipes().catch(() => []),
          ]);
          setSupplies(suppliesData);
          setRecipes(recipesData);
        }
      } catch (err) {
        console.error(err);
        setError(
          mode === "edit"
            ? "Error al cargar la receta."
            : "Error al cargar los insumos."
        );
      } finally {
        setLoadingInit(false);
      }
    };

    loadData();
  }, [router, mode, recipeId]);

  // Ingredient interactions
  const addIngredient = () => {
    setIngredients([...ingredients, { supplyId: 0, quantity: 1, unit: "" }]);
    setIsDirty(true);
  };

  const removeIngredient = (index: number) => {
    const newIngs = [...ingredients];
    newIngs.splice(index, 1);
    setIngredients(newIngs);
    setIsDirty(true);
  };

  const updateIngredient = (
    index: number,
    field: keyof CreateRecipeIngredientDto,
    value: string | number
  ) => {
    const newIngs = [...ingredients];
    newIngs[index] = { ...newIngs[index], [field]: value };
    setIngredients(newIngs);
    setIsDirty(true);
  };

  const handleSupplyChange = (index: number, supplyIdStr: string) => {
    const supplyId = Number(supplyIdStr);
    const supply = supplies.find((s) => Number(s.id) === supplyId);

    const newIngs = [...ingredients];
    newIngs[index] = {
      ...newIngs[index],
      supplyId,
      unit: supply ? supply.unit : newIngs[index].unit,
    };
    setIngredients(newIngs);
    setIsDirty(true);
  };

  // Presentation interactions
  const addPresentation = () => {
    setPresentations([...presentations, createEmptyPresentation()]);
  };

  const removePresentation = (pIdx: number) => {
    const next = [...presentations];
    next.splice(pIdx, 1);
    setPresentations(next);
    setPackagingCosts((prev) => {
      const updated: Record<number, number> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const idx = Number(k);
        if (idx < pIdx) updated[idx] = v;
        else if (idx > pIdx) updated[idx - 1] = v;
      });
      return updated;
    });
  };

  const updatePresentation = <K extends keyof PresentationForm>(
    pIdx: number,
    field: K,
    value: PresentationForm[K]
  ) => {
    const next = [...presentations];
    next[pIdx] = { ...next[pIdx], [field]: value };
    setPresentations(next);
  };

  const addPackagingItem = (pIdx: number) => {
    const next = [...presentations];
    next[pIdx] = {
      ...next[pIdx],
      packagingItems: [
        ...next[pIdx].packagingItems,
        { supplyId: 0, quantity: 1, unit: "" },
      ],
    };
    setPresentations(next);
    setIsDirty(true);
  };

  const removePackagingItem = (pIdx: number, itemIdx: number) => {
    const next = [...presentations];
    const items = [...next[pIdx].packagingItems];
    items.splice(itemIdx, 1);
    next[pIdx] = { ...next[pIdx], packagingItems: items };
    setPresentations(next);
    setIsDirty(true);
  };

  const handlePackagingSupplyChange = (
    pIdx: number,
    itemIdx: number,
    supplyIdStr: string
  ) => {
    const supplyId = Number(supplyIdStr);
    const supply = supplies.find((s) => Number(s.id) === supplyId);
    const next = [...presentations];
    const items = [...next[pIdx].packagingItems];
    items[itemIdx] = {
      ...items[itemIdx],
      supplyId,
      unit: supply ? supply.unit : items[itemIdx].unit,
    };
    next[pIdx] = { ...next[pIdx], packagingItems: items };
    setPresentations(next);
    setIsDirty(true);
  };

  const updatePackagingItem = (
    pIdx: number,
    itemIdx: number,
    field: keyof PackagingItemForm,
    value: string | number
  ) => {
    const next = [...presentations];
    const items = [...next[pIdx].packagingItems];
    items[itemIdx] = { ...items[itemIdx], [field]: value };
    next[pIdx] = { ...next[pIdx], packagingItems: items };
    setPresentations(next);
    setIsDirty(true);
  };

  const calculateCosts = async () => {
    const validIngredients = ingredients.filter(
      (i) => i.supplyId > 0 && i.quantity > 0 && i.unit !== ""
    );
    if (validIngredients.length === 0) {
      setError("Debes agregar al menos un ingrediente válido para calcular.");
      return;
    }

    setCalculating(true);
    setError(null);
    try {
      const pkgCostsMap: Record<number, number> = {};
      const [result] = await Promise.all([
        recipesService.estimateCost(validIngredients),
        ...(isIntermediate
          ? presentations.map(async (pres, idx) => {
              const validPkg = pres.packagingItems.filter(
                (it) => it.supplyId > 0 && it.quantity > 0 && it.unit !== ""
              );
              if (validPkg.length > 0) {
                try {
                  const res = await recipesService.estimateCost(validPkg);
                  pkgCostsMap[idx] = res.totals.totalReplacementCost;
                } catch {
                  pkgCostsMap[idx] = 0;
                }
              } else {
                pkgCostsMap[idx] = 0;
              }
            })
          : []),
      ]);
      setPreviewCosts(result);
      setPackagingCosts(pkgCostsMap);
      setIsDirty(false);
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message);
      else setError("Error al calcular los costos.");
    } finally {
      setCalculating(false);
    }
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDirty) {
      setError("Por favor, calcula o actualiza los costos antes de guardar.");
      return;
    }

    const validIngredients = ingredients.filter(
      (i) => i.supplyId > 0 && i.quantity > 0 && i.unit !== ""
    );
    if (validIngredients.length === 0) {
      setError("Agrega al menos un ingrediente válido.");
      return;
    }

    if (isIntermediate) {
      if (presentations.length > 0 && (!yieldQuantity || Number(yieldQuantity) <= 0)) {
        setError("Ingresa un Rendimiento Base válido (ej. 8000 ml) para calcular las presentaciones.");
        return;
      }

      for (let i = 0; i < presentations.length; i++) {
        const p = presentations[i];
        if (!p.name.trim()) {
          setError(`Ingresa un nombre para la Presentación #${i + 1}.`);
          return;
        }
        if (!p.baseQuantityRequired || Number(p.baseQuantityRequired) <= 0) {
          setError(`Ingresa un consumo de base válido para "${p.name}".`);
          return;
        }
        const hasIncompletePkg = p.packagingItems.some(
          (item) =>
            (item.supplyId > 0 || item.quantity > 0) &&
            (item.supplyId <= 0 || item.quantity <= 0 || !item.unit)
        );
        if (hasIncompletePkg) {
          setError(`Completa o elimina los empaques incompletos en "${p.name}".`);
          return;
        }
      }
    }

    setSaving(true);
    setError(null);
    try {
      const payload: CreateRecipeDto = {
        name: name.trim(),
        description: description || "Sin descripción",
        portions: Number(portions) > 0 ? Number(portions) : 1,
        ingredients: validIngredients,
        category: category.trim() || "Sin Categoría",
        isIntermediate,
        ...(isIntermediate && associatedSupplyId
          ? { associatedSupplyId: Number(associatedSupplyId) }
          : {}),
        ...(isIntermediate && Number(yieldQuantity) > 0
          ? {
              yieldQuantity: Number(yieldQuantity),
              yieldUnit: yieldUnit.trim() || "ml",
            }
          : {}),
        ...(isIntermediate
          ? {
              presentations: presentations.map((p) => ({
                name: p.name.trim(),
                baseQuantityRequired: Number(p.baseQuantityRequired),
                retailPrice: Number(p.retailPrice) || 0,
                wholesalePrice: Number(p.wholesalePrice) || 0,
                isPromotional: Boolean(p.isPromotional),
                packagingItems: p.packagingItems
                  .filter(
                    (item) => item.supplyId > 0 && item.quantity > 0 && item.unit !== ""
                  )
                  .map((item) => ({
                    supplyId: Number(item.supplyId),
                    quantity: Number(item.quantity),
                    unit: item.unit,
                  })),
              })),
            }
          : {}),
      };

      if (mode === "edit" && recipeId) {
        await recipesService.updateRecipe(recipeId, payload);
      } else {
        await recipesService.createRecipe(payload);
      }
      router.push("/recipes");
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message);
      else
        setError(
          mode === "edit"
            ? "Error al actualizar la receta."
            : "Error al crear la receta."
        );
    } finally {
      setSaving(false);
    }
  };

  if (loadingInit) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center p-8 bg-stone-50">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const validPortions = Number(portions) > 0 ? Number(portions) : 1;
  const totalBatchReplacementCost = previewCosts?.totals.totalReplacementCost || 0;
  const numericYieldQty = Number(yieldQuantity) || 0;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-800 pb-20">
      {/* Header */}
      <div className="bg-white border-b border-stone-200 sticky top-0 z-20">
        <div className="max-w-[1600px] mx-auto px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Link
              href="/recipes"
              className="text-stone-400 hover:text-stone-700 transition-colors p-2 -ml-2 rounded-lg hover:bg-stone-100"
            >
              <ArrowLeft size={20} />
            </Link>
            <div>
              <h1 className="text-xl font-bold text-stone-800">
                {mode === "edit" ? "Editar Receta" : "Diseñador de Recetas"}
              </h1>
              <p className="text-xs text-stone-500">
                {mode === "edit"
                  ? "Actualiza tu fórmula, presentaciones y viabilidad financiera."
                  : "Crea tu fórmula, presentaciones y analiza la viabilidad financiera."}
              </p>
            </div>
          </div>
          <button
            type="submit"
            form="recipe-form"
            disabled={saving || isDirty}
            className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-stone-800 hover:bg-stone-900 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            {saving ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <Save size={18} />
            )}
            {mode === "edit" ? "Actualizar Receta" : "Guardar Receta"}
          </button>
        </div>
      </div>

      <div className="max-w-[1600px] mx-auto p-6">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center gap-3 shadow-sm">
            <AlertCircle size={20} className="shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-8 items-start">
          {/* LEFT COLUMN: Recipe Structure */}
          <div className="w-full lg:w-3/5 xl:w-2/3 space-y-6">
            <form id="recipe-form" onSubmit={handleSaveRecipe} className="space-y-6">
              {/* 1. Basic Info */}
              <div className="bg-white p-6 rounded-2xl border border-stone-200/60 shadow-sm">
                <h3 className="text-lg font-bold text-stone-800 mb-4 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-stone-100 flex items-center justify-center text-xs text-stone-500">
                    1
                  </span>
                  Configuración General
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-5">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1.5">
                      Nombre de la Receta
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej. Base de Chicha Artesanal"
                      className="w-full px-4 py-2.5 border border-stone-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-stone-800 bg-stone-50/50 transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1.5">
                      Rendimiento (Porciones/Tandas)
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="0.01"
                      value={portions}
                      onChange={(e) => setPortions(e.target.value)}
                      placeholder="Ej. 1"
                      className="w-full px-4 py-2.5 border border-stone-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-stone-800 bg-stone-50/50 transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-end">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1.5">
                      Categoría de Agrupación
                    </label>
                    <select
                      value={isNewCatCustom ? "custom" : category}
                      onChange={(e) => {
                        if (e.target.value === "custom") {
                          setIsNewCatCustom(true);
                          setCategory("");
                        } else {
                          setIsNewCatCustom(false);
                          setCategory(e.target.value);
                        }
                      }}
                      className="w-full px-4 py-2.5 border border-stone-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-stone-800 bg-stone-50/50 transition-colors"
                    >
                      <option value="">Seleccionar categoría...</option>
                      {existingCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                      <option value="custom">+ Agregar Nueva Categoría</option>
                    </select>
                    {isNewCatCustom && (
                      <input
                        type="text"
                        required
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        placeholder="Escribe la nueva categoría..."
                        className="w-full mt-2 px-4 py-2.5 border border-stone-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-stone-800 bg-stone-50/50 transition-colors"
                      />
                    )}
                  </div>

                  <div className="bg-stone-50 p-3 rounded-xl border border-stone-200/80">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <div className="relative">
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={isIntermediate}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsIntermediate(checked);
                            if (checked && !yieldUnit) setYieldUnit("ml");
                          }}
                        />
                        <div
                          className={`block w-10 h-6 rounded-full transition-colors ${
                            isIntermediate ? "bg-amber-500" : "bg-stone-300"
                          }`}
                        ></div>
                        <div
                          className={`absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${
                            isIntermediate ? "translate-x-4" : ""
                          }`}
                        ></div>
                      </div>
                      <div>
                        <p className="text-sm font-bold text-stone-800">
                          ¿Es Semielaborado / Intermedia?
                        </p>
                        <p className="text-[10px] text-stone-500 leading-tight">
                          Activa para producir base por lote y envasar en presentaciones o usar en otras recetas.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {isIntermediate && (
                  <div className="mt-5 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                    {/* Rendimiento Base */}
                    <div className="p-4 bg-blue-50/50 border border-blue-200/70 rounded-xl">
                      <h4 className="text-sm font-bold text-blue-950 mb-1 flex items-center gap-2">
                        <Layers size={16} className="text-blue-600" />
                        Rendimiento Base de la Tanda
                      </h4>
                      <p className="text-xs text-blue-800/80 mb-3">
                        Indica cuánto volumen o peso total produce una tanda de este semielaborado (ej. 8000 ml).
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-blue-900 mb-1">
                            Cantidad Base (yieldQuantity)
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={yieldQuantity}
                            onChange={(e) => setYieldQuantity(e.target.value)}
                            placeholder="Ej. 8000"
                            className="w-full px-3.5 py-2.5 border border-blue-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-stone-800 bg-white font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-blue-900 mb-1">
                            Unidad Base (yieldUnit)
                          </label>
                          <select
                            value={yieldUnit}
                            onChange={(e) => setYieldUnit(e.target.value)}
                            className="w-full px-3.5 py-2.5 border border-blue-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-stone-800 bg-white font-semibold"
                          >
                            {yieldUnitOptions.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Optional Associated Supply */}
                    <div className="p-4 bg-amber-50/50 border border-amber-200/50 rounded-xl">
                      <label className="block text-sm font-bold text-amber-900 mb-1">
                        Insumo Destino{" "}
                        <span className="text-xs font-normal text-amber-700">
                          (Opcional — solo si alimenta a otras recetas)
                        </span>
                      </label>
                      <p className="text-xs text-amber-700/80 mb-3">
                        Si esta base se usa como ingrediente en otras recetas, selecciona el insumo que recibirá su stock. Si solo la envasas en presentaciones, déjalo vacío.
                      </p>
                      <select
                        value={associatedSupplyId}
                        onChange={(e) => setAssociatedSupplyId(e.target.value)}
                        className="w-full px-4 py-2.5 border border-amber-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none text-stone-800 bg-white shadow-sm"
                      >
                        <option value="">Ninguno (solo presentaciones de venta)</option>
                        {supplies.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Ingredients List */}
              <div className="bg-white p-6 rounded-2xl border border-stone-200/60 shadow-sm">
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-lg font-bold text-stone-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-stone-100 flex items-center justify-center text-xs text-stone-500">
                      2
                    </span>
                    Fórmula Dinámica
                  </h3>
                  <button
                    type="button"
                    onClick={addIngredient}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-md transition-colors"
                  >
                    <Plus size={14} />
                    Añadir Insumo
                  </button>
                </div>

                <div className="space-y-3">
                  {ingredients.map((ing, idx) => {
                    const supply = supplies.find((s) => Number(s.id) === ing.supplyId);
                    const availableUnits = supply
                      ? [supply.unit, ...(supply.unitConversions?.map((c) => c.name) || [])]
                      : [];

                    return (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row gap-3 items-start sm:items-center p-3 rounded-xl hover:bg-stone-50 transition-colors border border-transparent hover:border-stone-100"
                      >
                        <div className="flex-1 w-full">
                          <label className="block text-[10px] font-semibold text-stone-400 uppercase tracking-wider mb-1 sm:hidden">
                            Insumo
                          </label>
                          <select
                            required
                            value={ing.supplyId || ""}
                            onChange={(e) => handleSupplyChange(idx, e.target.value)}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800"
                          >
                            <option value="" disabled>
                              Seleccionar...
                            </option>
                            {supplies.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.unit})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="w-full sm:w-28">
                          <label className="block text-[10px] font-semibold text-stone-400 uppercase tracking-wider mb-1 sm:hidden">
                            Cantidad
                          </label>
                          <input
                            type="number"
                            required
                            min="0.01"
                            step="0.01"
                            value={ing.quantity || ""}
                            onChange={(e) =>
                              updateIngredient(idx, "quantity", Number(e.target.value))
                            }
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800"
                            placeholder="0.0"
                          />
                        </div>

                        <div className="w-full sm:w-32">
                          <label className="block text-[10px] font-semibold text-stone-400 uppercase tracking-wider mb-1 sm:hidden">
                            Unidad
                          </label>
                          <select
                            required
                            disabled={!supply}
                            value={ing.unit}
                            onChange={(e) => updateIngredient(idx, "unit", e.target.value)}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800 disabled:bg-stone-50 disabled:text-stone-400"
                          >
                            <option value="" disabled>
                              Unidad
                            </option>
                            {availableUnits.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="self-end sm:self-auto pt-1 sm:pt-0">
                          <button
                            type="button"
                            onClick={() => removeIngredient(idx)}
                            className="p-2 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Eliminar fila"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {ingredients.length === 0 && (
                  <div className="py-12 text-center text-stone-500 bg-stone-50 rounded-xl border-2 border-dashed border-stone-200">
                    <p className="text-sm">La fórmula está vacía.</p>
                  </div>
                )}
              </div>

              {/* 3. Presentaciones de Venta (only when isIntermediate) */}
              {isIntermediate && (
                <div className="bg-white p-6 rounded-2xl border border-stone-200/60 shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                    <div>
                      <h3 className="text-lg font-bold text-stone-800 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center text-xs font-bold">
                          3
                        </span>
                        Presentaciones de Venta
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Configura los formatos en los que se envasará este semielaborado, sus empaques y precios Detal / Mayorista.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addPresentation}
                      className="flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-colors shadow-sm shrink-0"
                    >
                      <Plus size={14} />
                      Añadir Presentación
                    </button>
                  </div>

                  {presentations.length === 0 ? (
                    <div className="py-10 px-4 text-center text-stone-500 bg-stone-50 rounded-xl border-2 border-dashed border-stone-200">
                      <Package size={32} className="mx-auto text-stone-300 mb-2" />
                      <p className="text-sm font-medium text-stone-600">
                        Sin presentaciones configuradas todavía
                      </p>
                      <p className="text-xs text-stone-400 mt-1">
                        Agrega presentaciones (ej. &ldquo;Vaso V7 (180 ml)&rdquo;, &ldquo;Botella 2L&rdquo;, &ldquo;Vasito Muestra 100 ml&rdquo;) para envasar a Vitrina.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {presentations.map((pres, pIdx) => {
                        const baseReq = Number(pres.baseQuantityRequired) || 0;
                        const estYield =
                          numericYieldQty > 0 && baseReq > 0
                            ? Math.floor(numericYieldQty / baseReq)
                            : null;
                        const baseCostPerUnit =
                          previewCosts && numericYieldQty > 0 && baseReq > 0
                            ? (totalBatchReplacementCost / numericYieldQty) * baseReq
                            : null;
                        const pkgCost = packagingCosts[pIdx] ?? 0;
                        const estUnitCost =
                          baseCostPerUnit !== null ? baseCostPerUnit + pkgCost : null;
                        const retailVal = Number(pres.retailPrice) || 0;
                        const wholesaleVal = Number(pres.wholesalePrice) || 0;
                        const retailMarginPct =
                          estUnitCost !== null && retailVal > 0
                            ? ((retailVal - estUnitCost) / retailVal) * 100
                            : null;
                        const wholesaleMarginPct =
                          estUnitCost !== null && wholesaleVal > 0
                            ? ((wholesaleVal - estUnitCost) / wholesaleVal) * 100
                            : null;

                        return (
                          <div
                            key={pIdx}
                            className="p-5 rounded-2xl border border-stone-200 bg-stone-50/40 space-y-4"
                          >
                            {/* Presentation Header */}
                            <div className="flex items-center justify-between gap-3 border-b border-stone-200/70 pb-3">
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-900 text-white text-xs font-bold">
                                  <Tag size={12} className="text-amber-400" />
                                  Presentación #{pIdx + 1}
                                </span>
                                {pres.isPromotional && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-700 border border-purple-200">
                                    Degustación / Muestra
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => removePresentation(pIdx)}
                                className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                title="Eliminar presentación"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>

                            {/* Presentation Fields */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                              <div className="sm:col-span-2">
                                <label className="block text-xs font-semibold text-stone-600 mb-1">
                                  Nombre de Presentación
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={pres.name}
                                  onChange={(e) =>
                                    updatePresentation(pIdx, "name", e.target.value)
                                  }
                                  placeholder='Ej. Vaso V7 (180 ml)'
                                  className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800 font-medium"
                                />
                              </div>

                              <div>
                                <label className="block text-xs font-semibold text-stone-600 mb-1">
                                  Consumo de Base ({yieldUnit || "ml"})
                                </label>
                                <div className="relative">
                                  <input
                                    type="number"
                                    required
                                    min="0.01"
                                    step="any"
                                    value={pres.baseQuantityRequired}
                                    onChange={(e) =>
                                      updatePresentation(
                                        pIdx,
                                        "baseQuantityRequired",
                                        e.target.value
                                      )
                                    }
                                    placeholder="Ej. 185"
                                    className="w-full px-3.5 py-2 pr-12 border border-stone-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800 font-medium"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">
                                    {yieldUnit || "ml"}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-end pb-1">
                                <label className="flex items-center gap-2.5 cursor-pointer select-none p-2 rounded-xl border border-stone-200 bg-white w-full hover:border-amber-300 transition-colors">
                                  <input
                                    type="checkbox"
                                    checked={pres.isPromotional}
                                    onChange={(e) =>
                                      updatePresentation(
                                        pIdx,
                                        "isPromotional",
                                        e.target.checked
                                      )
                                    }
                                    className="w-4 h-4 accent-amber-600 rounded"
                                  />
                                  <span className="text-xs font-semibold text-stone-700 leading-tight">
                                    Formato de Degustación / Muestra
                                  </span>
                                </label>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs font-semibold text-stone-600 mb-1">
                                  Precio Detal (retailPrice)
                                </label>
                                <div className="relative">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">
                                    $
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={pres.retailPrice}
                                    onChange={(e) =>
                                      updatePresentation(
                                        pIdx,
                                        "retailPrice",
                                        e.target.value
                                      )
                                    }
                                    className="w-full pl-7 pr-3.5 py-2 border border-stone-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800 font-semibold"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-xs font-semibold text-stone-600 mb-1">
                                  Precio Mayorista (wholesalePrice)
                                </label>
                                <div className="relative">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">
                                    $
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={pres.wholesalePrice}
                                    onChange={(e) =>
                                      updatePresentation(
                                        pIdx,
                                        "wholesalePrice",
                                        e.target.value
                                      )
                                    }
                                    className="w-full pl-7 pr-3.5 py-2 border border-stone-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800 font-semibold"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Packaging Items */}
                            <div className="bg-white rounded-xl border border-stone-200/80 p-4">
                              <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                                  <Package size={14} className="text-amber-600" />
                                  Descartables y Empaques (por unidad)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addPackagingItem(pIdx)}
                                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors"
                                >
                                  <Plus size={12} />
                                  Añadir Empaque
                                </button>
                              </div>

                              {pres.packagingItems.length === 0 ? (
                                <p className="text-xs text-stone-400 italic">
                                  Sin empaques/descartables asignados (ej. vaso, tapa, etiqueta, pitillo).
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {pres.packagingItems.map((item, itemIdx) => {
                                    const pkgSupply = supplies.find(
                                      (s) => Number(s.id) === item.supplyId
                                    );
                                    const pkgUnits = pkgSupply
                                      ? [
                                          pkgSupply.unit,
                                          ...(pkgSupply.unitConversions?.map(
                                            (c) => c.name
                                          ) || []),
                                        ]
                                      : [];

                                    return (
                                      <div
                                        key={itemIdx}
                                        className="flex flex-col sm:flex-row gap-2 items-start sm:items-center"
                                      >
                                        <select
                                          value={item.supplyId || ""}
                                          onChange={(e) =>
                                            handlePackagingSupplyChange(
                                              pIdx,
                                              itemIdx,
                                              e.target.value
                                            )
                                          }
                                          className="flex-1 w-full px-3 py-1.5 border border-stone-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 bg-stone-50/50 text-stone-800"
                                        >
                                          <option value="" disabled>
                                            Seleccionar descartable / empaque...
                                          </option>
                                          {packagingSupplies.length > 0 && (
                                            <optgroup label="Empaque y Desechables">
                                              {packagingSupplies.map((s) => (
                                                <option key={s.id} value={s.id}>
                                                  {s.name} ({s.unit})
                                                </option>
                                              ))}
                                            </optgroup>
                                          )}
                                          {otherSupplies.length > 0 && (
                                            <optgroup label="Otros Insumos">
                                              {otherSupplies.map((s) => (
                                                <option key={s.id} value={s.id}>
                                                  {s.name} ({s.unit})
                                                </option>
                                              ))}
                                            </optgroup>
                                          )}
                                        </select>

                                        <input
                                          type="number"
                                          min="0.01"
                                          step="any"
                                          value={item.quantity || ""}
                                          onChange={(e) =>
                                            updatePackagingItem(
                                              pIdx,
                                              itemIdx,
                                              "quantity",
                                              Number(e.target.value)
                                            )
                                          }
                                          placeholder="Cant."
                                          className="w-full sm:w-24 px-3 py-1.5 border border-stone-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800"
                                        />

                                        <select
                                          disabled={!pkgSupply}
                                          value={item.unit}
                                          onChange={(e) =>
                                            updatePackagingItem(
                                              pIdx,
                                              itemIdx,
                                              "unit",
                                              e.target.value
                                            )
                                          }
                                          className="w-full sm:w-28 px-3 py-1.5 border border-stone-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 bg-white text-stone-800 disabled:bg-stone-50 disabled:text-stone-400"
                                        >
                                          <option value="" disabled>
                                            Unidad
                                          </option>
                                          {pkgUnits.map((u) => (
                                            <option key={u} value={u}>
                                              {u}
                                            </option>
                                          ))}
                                        </select>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            removePackagingItem(pIdx, itemIdx)
                                          }
                                          className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                          title="Eliminar empaque"
                                        >
                                          <Trash2 size={15} />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* Live Estimation Strip */}
                            {(estYield !== null || estUnitCost !== null) && (
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-stone-200/70 text-xs">
                                <div className="bg-white rounded-lg p-2.5 border border-stone-200/70">
                                  <p className="text-[10px] font-bold uppercase text-stone-400">
                                    Rend. Estimado
                                  </p>
                                  <p className="font-bold text-stone-800 mt-0.5">
                                    {estYield !== null ? `${estYield} uds` : "—"}
                                  </p>
                                </div>
                                <div className="bg-white rounded-lg p-2.5 border border-stone-200/70">
                                  <p className="text-[10px] font-bold uppercase text-stone-400">
                                    Costo Unit. Est.
                                  </p>
                                  <p className="font-bold text-amber-700 mt-0.5">
                                    {estUnitCost !== null
                                      ? formatCurrency(estUnitCost)
                                      : "—"}
                                  </p>
                                </div>
                                <div className="bg-white rounded-lg p-2.5 border border-stone-200/70">
                                  <p className="text-[10px] font-bold uppercase text-stone-400">
                                    Margen Detal
                                  </p>
                                  <p
                                    className={`font-bold mt-0.5 ${
                                      retailMarginPct === null
                                        ? "text-stone-400"
                                        : retailMarginPct >= 30
                                          ? "text-emerald-600"
                                          : retailMarginPct >= 0
                                            ? "text-amber-600"
                                            : "text-red-600"
                                    }`}
                                  >
                                    {retailMarginPct !== null
                                      ? `${retailMarginPct.toFixed(1)}%`
                                      : "—"}
                                  </p>
                                </div>
                                <div className="bg-white rounded-lg p-2.5 border border-stone-200/70">
                                  <p className="text-[10px] font-bold uppercase text-stone-400">
                                    Margen Mayorista
                                  </p>
                                  <p
                                    className={`font-bold mt-0.5 ${
                                      wholesaleMarginPct === null
                                        ? "text-stone-400"
                                        : wholesaleMarginPct >= 20
                                          ? "text-emerald-600"
                                          : wholesaleMarginPct >= 0
                                            ? "text-amber-600"
                                            : "text-red-600"
                                    }`}
                                  >
                                    {wholesaleMarginPct !== null
                                      ? `${wholesaleMarginPct.toFixed(1)}%`
                                      : "—"}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>

          {/* RIGHT COLUMN: Financial Analysis */}
          <div className="w-full lg:w-2/5 xl:w-1/3">
            <div className="sticky top-[88px] space-y-6">
              {/* Cost Action Panel */}
              <div className="bg-stone-900 rounded-2xl p-6 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 rounded-full blur-3xl transform translate-x-10 -translate-y-10 pointer-events-none"></div>

                <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2 relative z-10">
                  <Calculator size={20} className="text-amber-500" />
                  Análisis Financiero
                </h3>
                <p className="text-sm text-stone-400 mb-6 relative z-10">
                  Calcula el impacto económico de tu fórmula{isIntermediate ? " y empaques" : ""}.
                </p>

                <button
                  type="button"
                  onClick={calculateCosts}
                  disabled={calculating || (!isDirty && previewCosts !== null)}
                  className={`w-full flex justify-center items-center gap-2 px-6 py-3.5 rounded-xl font-medium text-sm transition-all shadow-sm relative z-10 ${
                    !isDirty && previewCosts !== null
                      ? "bg-stone-800 text-emerald-400 cursor-not-allowed border border-emerald-900/50"
                      : isDirty && previewCosts !== null
                        ? "bg-amber-600 hover:bg-amber-500 text-white animate-pulse"
                        : "bg-white text-stone-900 hover:bg-stone-200"
                  }`}
                >
                  {calculating ? (
                    <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : !isDirty && previewCosts !== null ? (
                    <CheckCircle2 size={20} />
                  ) : (
                    <Calculator size={20} />
                  )}

                  {!isDirty && previewCosts !== null
                    ? "Costos Calculados"
                    : isDirty && previewCosts !== null
                      ? "Actualizar Costos"
                      : "Calcular Costos"}
                </button>

                {previewCosts && (
                  <div
                    className={`mt-6 pt-6 border-t border-stone-800 transition-opacity duration-300 ${
                      isDirty ? "opacity-40 grayscale" : "opacity-100"
                    } relative z-10`}
                  >
                    <div className="bg-stone-800/50 rounded-xl p-4 mb-4 border border-stone-700/50">
                      <p className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1">
                        Costo Total Reposición (Base)
                      </p>
                      <p className="text-3xl font-black text-white">
                        {formatCurrency(previewCosts.totals.totalReplacementCost)}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-stone-800/30 rounded-xl p-4">
                        <p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-1">
                          Costo FIFO
                        </p>
                        <p className="text-lg font-bold text-stone-200">
                          {formatCurrency(previewCosts.totals.totalFifoCost)}
                        </p>
                      </div>
                      <div className="bg-amber-900/20 rounded-xl p-4 border border-amber-900/30">
                        <p className="text-[10px] font-bold text-amber-500/80 uppercase tracking-widest mb-1">
                          {isIntermediate && numericYieldQty > 0
                            ? `Costo x ${yieldUnit || "ud"}`
                            : "Unitario (Reposición)"}
                        </p>
                        <p className="text-lg font-bold text-amber-400">
                          {isIntermediate && numericYieldQty > 0
                            ? formatCurrency(
                                previewCosts.totals.totalReplacementCost / numericYieldQty
                              )
                            : formatCurrency(
                                previewCosts.totals.totalReplacementCost / validPortions
                              )}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Table Breakdown */}
              {previewCosts && (
                <div
                  className={`bg-white rounded-2xl border border-stone-200/60 shadow-sm overflow-hidden transition-opacity duration-300 ${
                    isDirty ? "opacity-40 grayscale" : "opacity-100"
                  }`}
                >
                  <div className="p-4 border-b border-stone-100 bg-stone-50/50 flex items-center gap-2">
                    <Info size={16} className="text-stone-400" />
                    <h4 className="text-sm font-semibold text-stone-700">
                      Desglose por Ingrediente
                    </h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="bg-white border-b border-stone-100 text-[10px] uppercase tracking-wider text-stone-400">
                          <th className="p-3 pl-4 font-medium">Insumo</th>
                          <th className="p-3 font-medium text-right">Cant.</th>
                          <th className="p-3 pr-4 font-medium text-right">
                            Aporte al Costo
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 bg-stone-50/20">
                        {previewCosts.items.map((item, idx) => {
                          const supplyName =
                            supplies.find((s) => Number(s.id) === Number(item.supplyId))
                              ?.name || "Desconocido";
                          const impactPercent =
                            previewCosts.totals.totalReplacementCost > 0
                              ? (item.replacementCost /
                                  previewCosts.totals.totalReplacementCost) *
                                100
                              : 0;

                          return (
                            <tr key={idx} className="hover:bg-white transition-colors">
                              <td className="p-3 pl-4">
                                <p className="font-medium text-stone-800">{supplyName}</p>
                                {item.stockWarning && (
                                  <span className="text-[10px] text-amber-600 font-medium">
                                    ⚠️ Bajo Stock
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-right">
                                <span className="text-stone-600">{item.quantity}</span>
                                <span className="text-stone-400 text-xs ml-1">
                                  {item.unit}
                                </span>
                              </td>
                              <td className="p-3 pr-4 text-right">
                                <p className="font-semibold text-stone-800">
                                  {formatCurrency(item.replacementCost)}
                                </p>
                                <p className="text-[10px] text-stone-500">
                                  {impactPercent.toFixed(1)}%
                                </p>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
