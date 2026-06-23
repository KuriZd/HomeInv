import { z } from 'zod';

export const INVENTORY_STATUSES = [
  'available',
  'out_of_stock',
  'broken',
  'expired',
  'discarded',
] as const;
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];

export const MOVEMENT_TYPES = [
  'add',
  'purchase',
  'consume',
  'adjust',
  'broken',
  'expired',
  'discarded',
  'manual_update',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), 'must be a valid ISO date')
  .nullable()
  .optional();

export const scanBodySchema = z.object({
  barcode: z
    .string()
    .trim()
    .min(4)
    .max(64)
    .regex(/^[A-Za-z0-9\-]+$/, 'barcode contains invalid characters'),
  quantity: z.number().positive().default(1),
  unit: z.string().trim().min(1).max(32).default('pieza'),
  location: z.string().trim().min(1).max(120),
  min_quantity: z.number().nonnegative().default(1),
  expiration_date: isoDate,
  purchase_date: isoDate,
  notes: z.string().max(2000).optional().default(''),
});

export const idParamSchema = z.object({
  id: z.string().uuid('id must be a valid UUID'),
});

export const consumeBodySchema = z.object({
  quantity: z.number().positive(),
  note: z.string().max(2000).optional().default(''),
});

export const brokenBodySchema = z.object({
  note: z.string().max(2000).optional().default(''),
});

export const patchInventorySchema = z
  .object({
    quantity: z.number().nonnegative().optional(),
    min_quantity: z.number().nonnegative().optional(),
    location: z.string().trim().min(1).max(120).optional(),
    expiration_date: isoDate,
    notes: z.string().max(2000).optional(),
    status: z.enum(INVENTORY_STATUSES).optional(),
    unit: z.string().trim().min(1).max(32).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one field must be provided',
  });

export const listInventoryQuerySchema = z.object({
  location: z.string().trim().optional(),
  status: z.enum(INVENTORY_STATUSES).optional(),
  barcode: z.string().trim().optional(),
  lowStock: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => {
      if (typeof v === 'boolean') return v;
      if (typeof v === 'string') return v.toLowerCase() === 'true';
      return undefined;
    }),
});

export type ScanBody = z.infer<typeof scanBodySchema>;
export type ConsumeBody = z.infer<typeof consumeBodySchema>;
export type BrokenBody = z.infer<typeof brokenBodySchema>;
export type PatchInventoryInput = z.infer<typeof patchInventorySchema>;
export type ListInventoryQuery = z.infer<typeof listInventoryQuerySchema>;

export interface InventoryItemRow {
  id: string;
  product_id: string;
  location_id: string;
  quantity: number;
  unit: string | null;
  min_quantity: number | null;
  status: InventoryStatus;
  purchase_date: string | null;
  expiration_date: string | null;
  broken_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryMovementRow {
  id: string;
  product_id: string;
  inventory_item_id: string | null;
  movement_type: MovementType;
  quantity: number;
  note: string | null;
  created_at: string;
}
