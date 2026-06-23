import { z } from 'zod';

export const barcodeParamSchema = z.object({
  barcode: z
    .string()
    .trim()
    .min(4, 'barcode must have at least 4 characters')
    .max(64, 'barcode must have at most 64 characters')
    .regex(/^[A-Za-z0-9\-]+$/, 'barcode contains invalid characters'),
});

export const listProductsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
});

export const createProductSchema = z.object({
  barcode: z
    .string()
    .trim()
    .min(4)
    .max(64)
    .regex(/^[A-Za-z0-9\-]+$/, 'barcode contains invalid characters'),
  name: z.string().trim().min(1).max(255),
  brand: z.string().trim().max(255).nullable().optional(),
  category: z.string().trim().max(255).nullable().optional(),
  image_url: z.string().url().max(2048).nullable().optional(),
});

export type BarcodeParam = z.infer<typeof barcodeParamSchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;

export interface ProductRow {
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
