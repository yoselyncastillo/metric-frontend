import { apiFetch } from "./api";

export type ProductLocationStatus = 'CASA' | 'LOCAL' | 'VENDIDO' | 'MERMA' | 'DEGUSTACION';
export type ProductPriceType = 'RETAIL' | 'WHOLESALE';

export interface ProductionBatch {
  id: number;
  recipe: {
    id: number;
    name: string;
  };
  quantityProduced: number;
  costPerUnit: number;
  createdAt: string;
}

export interface FinishedProduct {
  id: number;
  productionBatch: ProductionBatch;
  recipe: { name: string; id: number }; // Added this based on backend returning 'recipe' relation
  presentationId?: number;
  presentationName?: string;
  presentation?: {
    id: number;
    name: string;
    retailPrice?: number | string;
    wholesalePrice?: number | string;
  } | null;
  priceType?: ProductPriceType;
  storeId?: number;
  store?: { id: number; name: string };
  quantity: number;
  price: number;
  location: ProductLocationStatus;
  amountPaid: number;
  amountPending: number;
  createdAt: string;
  updatedAt: string;
  movedToLocalAt?: string;
  soldAt?: string;
}

export const vitrinaService = {
  getFinishedProducts: () => {
    return apiFetch<FinishedProduct[]>('/production/finished-products');
  },

  updateProduct: (
    id: number,
    data: {
      location?: ProductLocationStatus;
      priceType?: 'RETAIL' | 'WHOLESALE' | null;
      price?: number;
      quantity?: number;
      amountPaid?: number;
      amountPending?: number;
    },
  ) => {
    return apiFetch<FinishedProduct>(`/production/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  deleteProduct: (id: number) => {
    return apiFetch<{ message: string }>(`/production/${id}`, {
      method: 'DELETE',
    });
  }
};
