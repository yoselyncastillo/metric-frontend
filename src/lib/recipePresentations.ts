import { Recipe, RecipePresentation } from '@/services/recipes';
import { ProductionBatchRecord } from '@/services/production';

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount || 0);
}

export function isSemiElaboratedRecipe(recipe?: Partial<Recipe> | null): boolean {
  if (!recipe) return false;
  return Boolean(recipe.isIntermediate || recipe.isSemiElaborated);
}

export function getRecipeAvailableStock(
  recipe: Pick<Recipe, 'id' | 'availableStock'>,
  batches: ProductionBatchRecord[] = []
): number {
  if (recipe.availableStock !== undefined && recipe.availableStock !== null) {
    return Math.max(0, Number(recipe.availableStock) || 0);
  }
  const batchTotal = batches
    .filter((b) => Number(b.recipe?.id ?? b.recipeId) === Number(recipe.id))
    .reduce((sum, b) => {
      const rem = b.remainingQuantity ?? b.availableQuantity ?? b.availableStock ?? 0;
      return sum + Math.max(0, Number(rem) || 0);
    }, 0);
  return batchTotal;
}

export interface ComputedMargin {
  marginPercent: number | null;
  profit: number | null;
}

function computeMargin(
  price: number,
  unitCost: number | null,
  apiMargin?: number,
  apiMarginPercent?: number,
  apiProfit?: number
): ComputedMargin {
  if (apiMarginPercent !== undefined && apiMarginPercent !== null) {
    return {
      marginPercent: Number(apiMarginPercent),
      profit:
        apiProfit !== undefined && apiProfit !== null
          ? Number(apiProfit)
          : unitCost !== null
            ? price - unitCost
            : null,
    };
  }

  if (apiMargin !== undefined && apiMargin !== null) {
    const numMargin = Number(apiMargin);
    if (unitCost !== null && price > 0) {
      const expectedProfit = price - unitCost;
      const expectedPercent = (expectedProfit / price) * 100;
      const looksLikeProfit =
        Math.abs(numMargin - expectedProfit) < 0.05 &&
        Math.abs(numMargin - expectedPercent) > 1;
      if (looksLikeProfit) {
        return { marginPercent: expectedPercent, profit: numMargin };
      }
      return { marginPercent: numMargin, profit: expectedProfit };
    }
    return { marginPercent: numMargin, profit: apiProfit ?? null };
  }

  if (unitCost !== null && price > 0) {
    const profit = price - unitCost;
    return {
      marginPercent: (profit / price) * 100,
      profit,
    };
  }

  return { marginPercent: null, profit: null };
}

export interface PresentationDisplayMetrics {
  estimatedYield: number | null;
  unitCost: number | null;
  retail: ComputedMargin;
  wholesale: ComputedMargin;
}

export function getPresentationMetrics(
  pres: RecipePresentation,
  recipe?: Pick<Recipe, 'yieldQuantity' | 'costSummary'> | null
): PresentationDisplayMetrics {
  const summaryMatch = recipe?.costSummary?.presentations?.find(
    (p) => (pres.id && p.id === pres.id) || p.name === pres.name
  );
  const merged = summaryMatch ? { ...summaryMatch, ...pres } : pres;

  const baseReq = Number(merged.baseQuantityRequired) || 0;
  const yieldQty = Number(recipe?.yieldQuantity) || 0;

  const estimatedYield =
    merged.estimatedYield !== undefined && merged.estimatedYield !== null
      ? Number(merged.estimatedYield)
      : yieldQty > 0 && baseReq > 0
        ? Math.floor(yieldQty / baseReq)
        : null;

  const unitCost =
    merged.unitCost !== undefined && merged.unitCost !== null
      ? Number(merged.unitCost)
      : null;

  const retailPrice = Number(merged.retailPrice) || 0;
  const wholesalePrice = Number(merged.wholesalePrice) || 0;

  return {
    estimatedYield,
    unitCost,
    retail: computeMargin(
      retailPrice,
      unitCost,
      merged.retailMargin,
      merged.retailMarginPercent,
      merged.retailProfit
    ),
    wholesale: computeMargin(
      wholesalePrice,
      unitCost,
      merged.wholesaleMargin,
      merged.wholesaleMarginPercent,
      merged.wholesaleProfit
    ),
  };
}
