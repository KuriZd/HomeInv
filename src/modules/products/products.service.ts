import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, ConflictError, NotFoundError } from '../../utils/errors';
import { lookupBarcodeExternal } from '../barcode/barcode.service';
import type { CreateProductInput, ProductRow } from './products.schemas';

export interface ProductLookupResult {
  product: ProductRow | null;
  source: 'local' | 'upcitemdb' | 'openfoodfacts' | 'not_found';
}

export interface ListProductsQuery {
  search?: string;
  limit: number;
  offset: number;
}

export async function listProducts(
  client: SupabaseClient,
  query: ListProductsQuery
): Promise<{ items: ProductRow[]; total: number }> {
  let builder = client
    .from('products')
    .select('*', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(query.offset, query.offset + query.limit - 1);

  if (query.search) {
    const term = `%${query.search}%`;
    builder = builder.or(
      `name.ilike.${term},brand.ilike.${term},barcode.ilike.${term}`
    );
  }

  const { data, error, count } = await builder;
  if (error) {
    throw new AppError(`Failed to list products: ${error.message}`, 500, 'DB_ERROR');
  }

  return { items: (data ?? []) as ProductRow[], total: count ?? 0 };
}

export async function findProductByBarcode(
  client: SupabaseClient,
  barcode: string
): Promise<ProductRow | null> {
  const { data, error } = await client
    .from('products')
    .select('*')
    .eq('barcode', barcode)
    .maybeSingle();

  if (error) {
    throw new AppError(`Failed to query products: ${error.message}`, 500, 'DB_ERROR');
  }
  return (data as ProductRow | null) ?? null;
}

export async function findProductById(
  client: SupabaseClient,
  id: string
): Promise<ProductRow | null> {
  const { data, error } = await client
    .from('products')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new AppError(`Failed to query products: ${error.message}`, 500, 'DB_ERROR');
  }
  return (data as ProductRow | null) ?? null;
}

export async function lookupOrImportByBarcode(
  client: SupabaseClient,
  barcode: string
): Promise<ProductLookupResult> {
  const local = await findProductByBarcode(client, barcode);
  if (local) {
    return { product: local, source: 'local' };
  }

  const external = await lookupBarcodeExternal(barcode);
  if (!external.found || !external.product) {
    return { product: null, source: 'not_found' };
  }

  const imported = await insertProduct(client, {
    barcode: external.product.barcode,
    name: external.product.name ?? `Producto ${barcode}`,
    brand: external.product.brand,
    category: external.product.category,
    image_url: external.product.image_url,
    source: external.product.source,
    raw_data: external.product.raw_data,
  });

  return { product: imported, source: external.product.source };
}

interface InsertProductPayload {
  barcode: string;
  name: string;
  brand: string | null;
  category: string | null;
  image_url: string | null;
  source: string;
  raw_data: Record<string, unknown> | null;
}

async function insertProduct(
  client: SupabaseClient,
  payload: InsertProductPayload
): Promise<ProductRow> {
  const { data, error } = await client
    .from('products')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    throw new AppError(`Failed to insert product: ${error.message}`, 500, 'DB_ERROR');
  }
  return data as ProductRow;
}

export async function createManualProduct(
  client: SupabaseClient,
  input: CreateProductInput
): Promise<ProductRow> {
  const existing = await findProductByBarcode(client, input.barcode);
  if (existing) {
    throw new ConflictError(`Product with barcode ${input.barcode} already exists`, {
      product_id: existing.id,
    });
  }

  return insertProduct(client, {
    barcode: input.barcode,
    name: input.name,
    brand: input.brand ?? null,
    category: input.category ?? null,
    image_url: input.image_url ?? null,
    source: 'manual',
    raw_data: null,
  });
}

export async function requireProductByBarcode(
  client: SupabaseClient,
  barcode: string
): Promise<ProductRow> {
  const product = await findProductByBarcode(client, barcode);
  if (!product) {
    throw new NotFoundError(`Product with barcode ${barcode} not found`);
  }
  return product;
}
