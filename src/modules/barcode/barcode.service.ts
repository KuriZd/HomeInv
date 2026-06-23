import { env } from '../../config/env';
import { ExternalServiceError } from '../../utils/errors';

export type BarcodeSource = 'upcitemdb' | 'openfoodfacts';

export interface ExternalProduct {
  barcode: string;
  name: string | null;
  brand: string | null;
  category: string | null;
  image_url: string | null;
  raw_data: Record<string, unknown>;
  source: BarcodeSource;
}

export interface BarcodeLookupResult {
  found: boolean;
  product: ExternalProduct | null;
}

const USER_AGENT =
  'inventario-casa-api/1.0 (contact: oscar.kuri.zamudio.damian@gmail.com)';

function pickFirst(value: string | undefined | null): string | null {
  if (!value) return null;
  const first = value.split(',')[0]?.trim();
  return first && first.length > 0 ? first : null;
}

interface UpcItemDbItem {
  ean?: string;
  upc?: string;
  title?: string;
  brand?: string;
  category?: string;
  images?: string[];
  [key: string]: unknown;
}

interface UpcItemDbResponse {
  code?: string;
  total?: number;
  items?: UpcItemDbItem[];
}

async function fetchFromUpcItemDb(
  barcode: string
): Promise<BarcodeLookupResult> {
  const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
  } catch (err) {
    throw new ExternalServiceError('Failed to reach UPCitemdb', {
      cause: err instanceof Error ? err.message : String(err),
    });
  }

  // 404 / 429 / 5xx → treat as miss so we can fall back, except 429 we surface
  if (response.status === 429) {
    throw new ExternalServiceError('UPCitemdb rate limit exceeded');
  }
  if (!response.ok) {
    return { found: false, product: null };
  }

  const json = (await response.json()) as UpcItemDbResponse;
  if (json.code !== 'OK' || !json.items || json.items.length === 0) {
    return { found: false, product: null };
  }

  const item = json.items[0];
  return {
    found: true,
    product: {
      barcode,
      name: item.title?.trim() || null,
      brand: pickFirst(item.brand ?? null),
      category: pickFirst(item.category ?? null),
      image_url: item.images?.[0] ?? null,
      raw_data: item as Record<string, unknown>,
      source: 'upcitemdb',
    },
  };
}

async function fetchFromOpenFoodFacts(
  barcode: string
): Promise<BarcodeLookupResult> {
  const url = `${env.OPENFOODFACTS_BASE_URL}/api/v2/product/${encodeURIComponent(barcode)}.json`;

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
  } catch (err) {
    throw new ExternalServiceError('Failed to reach Open Food Facts', {
      cause: err instanceof Error ? err.message : String(err),
    });
  }

  if (!response.ok) {
    if (response.status === 404) {
      return { found: false, product: null };
    }
    throw new ExternalServiceError(
      `Open Food Facts responded with status ${response.status}`
    );
  }

  const json = (await response.json()) as {
    status?: number;
    product?: Record<string, unknown>;
  };

  if (json.status !== 1 || !json.product) {
    return { found: false, product: null };
  }

  const raw = json.product;
  const name =
    (raw.product_name as string | undefined) ||
    (raw.product_name_es as string | undefined) ||
    (raw.product_name_en as string | undefined) ||
    (raw.generic_name as string | undefined) ||
    null;

  const image_url =
    (raw.image_front_url as string | undefined) ||
    (raw.image_url as string | undefined) ||
    null;

  return {
    found: true,
    product: {
      barcode,
      name: name ?? null,
      brand: pickFirst(raw.brands as string | undefined),
      category: pickFirst(raw.categories as string | undefined),
      image_url,
      raw_data: raw,
      source: 'openfoodfacts',
    },
  };
}

export async function lookupBarcodeExternal(
  barcode: string
): Promise<BarcodeLookupResult> {
  // 1. UPCitemdb (primary) — wide retail catalog
  try {
    const upc = await fetchFromUpcItemDb(barcode);
    if (upc.found) return upc;
  } catch (err) {
    // Log and continue to OFF — primary failure should not block fallback
    console.warn('[barcode] UPCitemdb lookup failed, falling back to OFF:', err);
  }

  // 2. Open Food Facts (fallback) — food-focused
  return fetchFromOpenFoodFacts(barcode);
}
