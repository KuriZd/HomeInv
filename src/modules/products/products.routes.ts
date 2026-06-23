import type { FastifyInstance } from 'fastify';
import { NotFoundError } from '../../utils/errors';
import { success } from '../../utils/response';
import {
  barcodeParamSchema,
  createProductSchema,
  listProductsQuerySchema,
} from './products.schemas';
import {
  createManualProduct,
  listProducts,
  lookupOrImportByBarcode,
} from './products.service';

export async function productsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/products', async (req, reply) => {
    const query = listProductsQuerySchema.parse(req.query);
    const { items, total } = await listProducts(req.supabase, query);
    return reply.send(
      success(items, {
        total,
        limit: query.limit,
        offset: query.offset,
        count: items.length,
      })
    );
  });

  app.get('/products/barcode/:barcode', async (req, reply) => {
    const { barcode } = barcodeParamSchema.parse(req.params);
    const result = await lookupOrImportByBarcode(req.supabase, barcode);

    if (!result.product) {
      throw new NotFoundError(
        `Product with barcode ${barcode} not found locally, in UPCitemdb, or in Open Food Facts. Capture it manually via POST /products.`,
        { barcode, must_capture_manually: true }
      );
    }

    return reply.send(success(result.product, { source: result.source }));
  });

  app.post('/products', async (req, reply) => {
    const input = createProductSchema.parse(req.body);
    const product = await createManualProduct(req.supabase, input);
    return reply.code(201).send(success(product, { source: 'manual' }));
  });
}
