export type InventoryStatus =
  | 'available'
  | 'out_of_stock'
  | 'broken'
  | 'expired'
  | 'discarded';

export type MovementType =
  | 'add'
  | 'purchase'
  | 'consume'
  | 'adjust'
  | 'broken'
  | 'expired'
  | 'discarded'
  | 'manual_update';

export interface Product {
  id: string;
  barcode: string;
  name: string | null;
  brand: string | null;
  category: string | null;
  image_url: string | null;
  source: string | null;
  raw_data: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface Location {
  id: string;
  name: string;
  description: string | null;
}

export interface InventoryView {
  id: string;
  product_id: string;
  name: string | null;
  brand: string | null;
  category: string | null;
  image_url: string | null;
  barcode: string;
  quantity: number;
  unit: string | null;
  location: string | null;
  location_id: string;
  status: InventoryStatus;
  expiration_date: string | null;
  purchase_date: string | null;
  min_quantity: number | null;
  notes: string | null;
  broken_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryMovement {
  id: string;
  product_id: string;
  inventory_item_id: string | null;
  movement_type: MovementType;
  quantity: number;
  note: string | null;
  created_at: string;
}

export interface ShoppingListEntry {
  inventory_id: string;
  product_id: string;
  name: string | null;
  brand: string | null;
  barcode: string;
  current_quantity: number;
  min_quantity: number | null;
  suggested_quantity: number;
  unit: string | null;
  location: string | null;
  status: InventoryStatus;
}
