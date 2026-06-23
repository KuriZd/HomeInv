import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AppError,
  BusinessRuleError,
  NotFoundError,
} from '../../utils/errors';
import {
  findLocationByName,
  findOrCreateLocation,
} from '../locations/locations.service';
import {
  findProductByBarcode,
  lookupOrImportByBarcode,
} from '../products/products.service';
import type { ProductRow } from '../products/products.schemas';
import type {
  BrokenBody,
  ConsumeBody,
  InventoryItemRow,
  InventoryMovementRow,
  InventoryStatus,
  ListInventoryQuery,
  MovementType,
  PatchInventoryInput,
  ScanBody,
} from './inventory.schemas';

export interface InventoryItemWithRelations extends InventoryItemRow {
  product: ProductRow | null;
  location: { id: string; name: string; description: string | null } | null;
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

const SELECT_WITH_RELATIONS = `
  *,
  product:products(*),
  location:locations(id, name, description)
`;

function toView(row: InventoryItemWithRelations): InventoryView {
  return {
    id: row.id,
    product_id: row.product_id,
    name: row.product?.name ?? null,
    brand: row.product?.brand ?? null,
    category: row.product?.category ?? null,
    image_url: row.product?.image_url ?? null,
    barcode: row.product?.barcode ?? '',
    quantity: row.quantity,
    unit: row.unit,
    location: row.location?.name ?? null,
    location_id: row.location_id,
    status: row.status,
    expiration_date: row.expiration_date,
    purchase_date: row.purchase_date,
    min_quantity: row.min_quantity,
    notes: row.notes,
    broken_at: row.broken_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function recordMovement(
  client: SupabaseClient,
  payload: {
    product_id: string;
    inventory_item_id: string | null;
    movement_type: MovementType;
    quantity: number;
    note?: string | null;
  }
): Promise<InventoryMovementRow> {
  const { data, error } = await client
    .from('inventory_movements')
    .insert({
      product_id: payload.product_id,
      inventory_item_id: payload.inventory_item_id,
      movement_type: payload.movement_type,
      quantity: payload.quantity,
      note: payload.note ?? null,
    })
    .select('*')
    .single();

  if (error) {
    throw new AppError(`Failed to record movement: ${error.message}`, 500, 'DB_ERROR');
  }
  return data as InventoryMovementRow;
}

async function getItemWithRelations(
  client: SupabaseClient,
  id: string
): Promise<InventoryItemWithRelations | null> {
  const { data, error } = await client
    .from('inventory_items')
    .select(SELECT_WITH_RELATIONS)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new AppError(
      `Failed to query inventory_items: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }
  return (data as unknown as InventoryItemWithRelations | null) ?? null;
}

async function requireItem(
  client: SupabaseClient,
  id: string
): Promise<InventoryItemWithRelations> {
  const item = await getItemWithRelations(client, id);
  if (!item) throw new NotFoundError(`Inventory item ${id} not found`);
  return item;
}

async function findItemByProductAndLocation(
  client: SupabaseClient,
  productId: string,
  locationId: string
): Promise<InventoryItemRow | null> {
  const { data, error } = await client
    .from('inventory_items')
    .select('*')
    .eq('product_id', productId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) {
    throw new AppError(
      `Failed to query inventory_items: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }
  return (data as InventoryItemRow | null) ?? null;
}

interface ScanResult {
  product: ProductRow;
  inventory: InventoryView;
  movement: InventoryMovementRow;
  created: boolean;
}

export async function scanAndAdd(
  client: SupabaseClient,
  input: ScanBody
): Promise<ScanResult> {
  const lookup = await lookupOrImportByBarcode(client, input.barcode);
  if (!lookup.product) {
    throw new NotFoundError(
      `Product with barcode ${input.barcode} could not be found locally, in UPCitemdb, or in Open Food Facts. Create it manually via POST /products before scanning.`,
      { barcode: input.barcode, must_capture_manually: true }
    );
  }
  const product = lookup.product;
  const location = await findOrCreateLocation(client, input.location);

  const existing = await findItemByProductAndLocation(client, product.id, location.id);

  let itemId: string;
  let created = false;
  let movementType: MovementType;

  if (existing) {
    const newQuantity = existing.quantity + input.quantity;
    const nextStatus: InventoryStatus = 'available';

    const { error: updateError } = await client
      .from('inventory_items')
      .update({
        quantity: newQuantity,
        unit: input.unit,
        min_quantity: input.min_quantity,
        expiration_date: input.expiration_date ?? existing.expiration_date,
        purchase_date: input.purchase_date ?? existing.purchase_date,
        notes: input.notes !== '' ? input.notes : existing.notes,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id);

    if (updateError) {
      throw new AppError(
        `Failed to update inventory_items: ${updateError.message}`,
        500,
        'DB_ERROR'
      );
    }
    itemId = existing.id;
    movementType = 'add';
  } else {
    const { data: inserted, error: insertError } = await client
      .from('inventory_items')
      .insert({
        product_id: product.id,
        location_id: location.id,
        quantity: input.quantity,
        unit: input.unit,
        min_quantity: input.min_quantity,
        status: 'available',
        purchase_date: input.purchase_date ?? null,
        expiration_date: input.expiration_date ?? null,
        notes: input.notes || null,
      })
      .select('id')
      .single();

    if (insertError || !inserted) {
      throw new AppError(
        `Failed to insert inventory_items: ${insertError?.message ?? 'unknown'}`,
        500,
        'DB_ERROR'
      );
    }
    itemId = (inserted as { id: string }).id;
    created = true;
    movementType = 'purchase';
  }

  const movement = await recordMovement(client, {
    product_id: product.id,
    inventory_item_id: itemId,
    movement_type: movementType,
    quantity: input.quantity,
    note: input.notes || null,
  });

  const refreshed = await requireItem(client, itemId);

  return {
    product,
    inventory: toView(refreshed),
    movement,
    created,
  };
}

export async function listInventory(
  client: SupabaseClient,
  query: ListInventoryQuery
): Promise<InventoryView[]> {
  let builder = client
    .from('inventory_items')
    .select(SELECT_WITH_RELATIONS)
    .order('updated_at', { ascending: false });

  if (query.status) {
    builder = builder.eq('status', query.status);
  }

  if (query.location) {
    const loc = await findLocationByName(client, query.location);
    if (!loc) return [];
    builder = builder.eq('location_id', loc.id);
  }

  if (query.barcode) {
    const product = await findProductByBarcode(client, query.barcode);
    if (!product) return [];
    builder = builder.eq('product_id', product.id);
  }

  const { data, error } = await builder;
  if (error) {
    throw new AppError(
      `Failed to list inventory_items: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }

  let rows = (data ?? []) as unknown as InventoryItemWithRelations[];

  if (query.lowStock) {
    rows = rows.filter(
      (r) =>
        r.status === 'out_of_stock' ||
        (typeof r.min_quantity === 'number' && r.quantity <= r.min_quantity)
    );
  }

  return rows.map(toView);
}

export async function consumeItem(
  client: SupabaseClient,
  id: string,
  body: ConsumeBody
): Promise<{ inventory: InventoryView; movement: InventoryMovementRow }> {
  const item = await requireItem(client, id);

  if (
    item.status === 'broken' ||
    item.status === 'expired' ||
    item.status === 'discarded'
  ) {
    throw new BusinessRuleError(
      `Cannot consume an item with status '${item.status}'. Adjust or remove it first.`
    );
  }

  const newQuantity = item.quantity - body.quantity;
  if (newQuantity < 0) {
    throw new BusinessRuleError(
      `Quantity to consume (${body.quantity}) exceeds available stock (${item.quantity})`,
      { available: item.quantity, requested: body.quantity }
    );
  }

  const newStatus: InventoryStatus =
    newQuantity === 0 ? 'out_of_stock' : 'available';

  const { error } = await client
    .from('inventory_items')
    .update({
      quantity: newQuantity,
      status: newStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) {
    throw new AppError(
      `Failed to update inventory_items: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }

  const movement = await recordMovement(client, {
    product_id: item.product_id,
    inventory_item_id: id,
    movement_type: 'consume',
    quantity: body.quantity,
    note: body.note,
  });

  const refreshed = await requireItem(client, id);
  return { inventory: toView(refreshed), movement };
}

export async function markBroken(
  client: SupabaseClient,
  id: string,
  body: BrokenBody
): Promise<{ inventory: InventoryView; movement: InventoryMovementRow }> {
  const item = await requireItem(client, id);

  const { error } = await client
    .from('inventory_items')
    .update({
      status: 'broken',
      broken_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) {
    throw new AppError(
      `Failed to update inventory_items: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }

  const movement = await recordMovement(client, {
    product_id: item.product_id,
    inventory_item_id: id,
    movement_type: 'broken',
    quantity: item.quantity,
    note: body.note,
  });

  const refreshed = await requireItem(client, id);
  return { inventory: toView(refreshed), movement };
}

export async function patchItem(
  client: SupabaseClient,
  id: string,
  input: PatchInventoryInput
): Promise<{
  inventory: InventoryView;
  movement: InventoryMovementRow | null;
}> {
  const item = await requireItem(client, id);

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (input.quantity !== undefined) updates.quantity = input.quantity;
  if (input.min_quantity !== undefined) updates.min_quantity = input.min_quantity;
  if (input.expiration_date !== undefined)
    updates.expiration_date = input.expiration_date;
  if (input.notes !== undefined) updates.notes = input.notes;
  if (input.status !== undefined) updates.status = input.status;
  if (input.unit !== undefined) updates.unit = input.unit;

  if (input.location !== undefined) {
    const loc = await findOrCreateLocation(client, input.location);
    updates.location_id = loc.id;
  }

  if (
    input.status === undefined &&
    input.quantity !== undefined &&
    item.status !== 'broken' &&
    item.status !== 'expired' &&
    item.status !== 'discarded'
  ) {
    updates.status = input.quantity === 0 ? 'out_of_stock' : 'available';
  }

  const { error } = await client
    .from('inventory_items')
    .update(updates)
    .eq('id', id);

  if (error) {
    throw new AppError(
      `Failed to update inventory_items: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }

  let movement: InventoryMovementRow | null = null;
  if (input.quantity !== undefined && input.quantity !== item.quantity) {
    const delta = input.quantity - item.quantity;
    movement = await recordMovement(client, {
      product_id: item.product_id,
      inventory_item_id: id,
      movement_type: 'adjust',
      quantity: delta,
      note: input.notes ?? 'manual adjust',
    });
  } else if (input.quantity === undefined && Object.keys(input).length > 0) {
    movement = await recordMovement(client, {
      product_id: item.product_id,
      inventory_item_id: id,
      movement_type: 'manual_update',
      quantity: 0,
      note: input.notes ?? 'manual field update',
    });
  }

  const refreshed = await requireItem(client, id);
  return { inventory: toView(refreshed), movement };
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

export async function shoppingList(
  client: SupabaseClient
): Promise<ShoppingListEntry[]> {
  const { data, error } = await client
    .from('inventory_items')
    .select(SELECT_WITH_RELATIONS);

  if (error) {
    throw new AppError(
      `Failed to query shopping list: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }

  const rows = (data ?? []) as unknown as InventoryItemWithRelations[];

  const filtered = rows.filter((r) => {
    if (r.status === 'out_of_stock') return true;
    if (typeof r.min_quantity === 'number' && r.quantity <= r.min_quantity) {
      return true;
    }
    return false;
  });

  return filtered.map((r) => {
    const minQty = r.min_quantity ?? 1;
    const suggested = Math.max(minQty - r.quantity, 1);
    return {
      inventory_id: r.id,
      product_id: r.product_id,
      name: r.product?.name ?? null,
      brand: r.product?.brand ?? null,
      barcode: r.product?.barcode ?? '',
      current_quantity: r.quantity,
      min_quantity: r.min_quantity,
      suggested_quantity: suggested,
      unit: r.unit,
      location: r.location?.name ?? null,
      status: r.status,
    };
  });
}

export async function getMovementsForItem(
  client: SupabaseClient,
  id: string
): Promise<InventoryMovementRow[]> {
  await requireItem(client, id);

  const { data, error } = await client
    .from('inventory_movements')
    .select('*')
    .eq('inventory_item_id', id)
    .order('created_at', { ascending: false });

  if (error) {
    throw new AppError(
      `Failed to query inventory_movements: ${error.message}`,
      500,
      'DB_ERROR'
    );
  }
  return (data ?? []) as InventoryMovementRow[];
}

export async function getItemView(
  client: SupabaseClient,
  id: string
): Promise<InventoryView> {
  const item = await requireItem(client, id);
  return toView(item);
}

export { requireItem };
export type { ProductRow };
