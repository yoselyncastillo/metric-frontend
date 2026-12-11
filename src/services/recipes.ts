import { apiFetch } from './api';
import { Supply } from './inventory';

export interface RecipeIngredient {
  id?: number | string;
  supplyId: number | string;
  quantity: number | string;
  unit: string;
  supply?: Supply;
}

export interface RecipePresentationPackagingItem {
  id?: number | string;
  supplyId: number | string;
  quantity: number | string;
  unit: string;
  supply?: Supply;
}

export interface RecipePresentation {
  id?: number | string;
  name: string;
  baseQuantityRequired: number | string;
  retailPrice: number | string;
  wholesalePrice: number | string;
  isPromotional?: boolean;
  packagingItems: RecipePresentationPackagingItem[];
  // API-calculated metrics per presentation
  estimatedYield?: number;
  unitCost?: number;
  baseCostPerUnit?: number;
  packagingCostPerUnit?: number;
  retailMargin?: number;
  wholesaleMargin?: number;
  retailMarginPercent?: number;
  wholesaleMarginPercent?: number;
  retailProfit?: number;
  wholesaleProfit?: number;
}

export interface RecipeCostSummary {
  totalFifoCost: number;
  totalReplacementCost: number;
  totalAverageCost: number;
  suggestedPrice: number;
  presentations?: RecipePresentation[];
}

export interface Recipe {
  id: number | string;
  name: string;
  description: string;
  portions: number;
  profitMargin: number | string;
  ingredients: RecipeIngredient[];
  costSummary?: RecipeCostSummary;
  category?: string;
  isIntermediate?: boolean;
  isSemiElaborated?: boolean;
  associatedSupplyId?: number;
  associatedSupply?: Supply;
  yieldQuantity?: number | string | null;
  yieldUnit?: string | null;
  presentations?: RecipePresentation[];
  availableStock?: number;
}

export interface CreateRecipeIngredientDto {
  supplyId: number;
  quantity: number;
  unit: string;
}

export interface CreatePresentationPackagingItemDto {
  supplyId: number;
  quantity: number;
  unit: string;
}

export interface CreateRecipePresentationDto {
  name: string;
  baseQuantityRequired: number;
  retailPrice: number;
  wholesalePrice: number;
  isPromotional: boolean;
  packagingItems: CreatePresentationPackagingItemDto[];
}

export interface CreateRecipeDto {
  name: string;
  description: string;
  portions: number;
  profitMargin?: number;
  ingredients: CreateRecipeIngredientDto[];
  category?: string;
  isIntermediate?: boolean;
  associatedSupplyId?: number;
  yieldQuantity?: number;
  yieldUnit?: string;
  presentations?: CreateRecipePresentationDto[];
}

export interface PreviewIngredientCost extends CreateRecipeIngredientDto {
  fifoCost: number;
  replacementCost: number;
  averageCost: number;
  stockWarning: boolean;
}

export interface PreviewCostsResult {
  items: PreviewIngredientCost[];
  totals: {
    totalFifoCost: number;
    totalReplacementCost: number;
    totalAverageCost: number;
  };
}

export const recipesService = {
  getRecipes: async (): Promise<Recipe[]> => {
    return apiFetch<Recipe[]>('/recipes');
  },
  
  getRecipeById: async (id: string | number): Promise<Recipe> => {
    return apiFetch<Recipe>(`/recipes/${id}`);
  },

  createRecipe: async (payload: CreateRecipeDto): Promise<Recipe> => {
    return apiFetch<Recipe>('/recipes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateRecipe: async (id: string | number, payload: Partial<CreateRecipeDto>): Promise<Recipe> => {
    return apiFetch<Recipe>(`/recipes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteRecipe: async (id: string | number): Promise<void> => {
    return apiFetch(`/recipes/${id}`, {
      method: 'DELETE',
    });
  },

  estimateCost: async (ingredients: CreateRecipeIngredientDto[]): Promise<PreviewCostsResult> => {
    return apiFetch<PreviewCostsResult>('/recipes/preview-costs', {
      method: 'POST',
      body: JSON.stringify(ingredients),
    });
  }
};
