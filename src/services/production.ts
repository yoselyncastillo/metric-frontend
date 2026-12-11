import { apiFetch } from './api';
import { RecipePresentation } from './recipes';

export interface ExecuteProductionDto {
  recipeId: number;
  quantity: number;
  realQuantity?: number; // Opcional, para cuando la merma/rendimiento real difiere del teórico
}

export type PackagingPriceType = 'RETAIL' | 'WHOLESALE';
export type PackagingDestination = 'CASA' | 'LOCAL';

export interface PackagePresentationDto {
  recipeId: number;
  presentationId: number;
  quantity: number;
  priceType: PackagingPriceType;
  destination: PackagingDestination;
  storeId?: number;
}

export interface ProductionBatchRecord {
  id: number;
  recipeId?: number;
  recipe?: {
    id: number;
    name: string;
    isIntermediate?: boolean;
    isSemiElaborated?: boolean;
    yieldQuantity?: number;
    yieldUnit?: string;
    presentations?: RecipePresentation[];
  };
  quantityProduced: number;
  remainingQuantity?: number;
  availableQuantity?: number;
  availableStock?: number;
  costPerUnit: number;
  createdAt: string;
}

export const productionService = {
  executeProduction: async (payload: ExecuteProductionDto): Promise<any> => {
    return apiFetch<any>('/production/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getBatches: async (): Promise<ProductionBatchRecord[]> => {
    return apiFetch<ProductionBatchRecord[]>('/production/batches');
  },

  packagePresentation: async (payload: PackagePresentationDto): Promise<any> => {
    return apiFetch<any>('/production/package', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        recipeId: Number(payload.recipeId),
        presentationId: Number(payload.presentationId),
        quantity: Number(payload.quantity),
        ...(payload.storeId ? { storeId: Number(payload.storeId) } : {}),
      }),
    });
  }
};
