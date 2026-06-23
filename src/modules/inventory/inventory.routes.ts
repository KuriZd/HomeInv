import type { FastifyInstance } from 'fastify';
import { success } from '../../utils/response';
import {
  brokenBodySchema,
  consumeBodySchema,
  idParamSchema,
  listInventoryQuerySchema,
  patchInventorySchema,
  scanBodySchema,
} from './inventory.schemas';
import {
  consumeItem,
  getItemView,
  getMovementsForItem,
  listInventory,
  markBroken,
  patchItem,
  scanAndAdd,
  shoppingList,
} from './inventory.service';

export async function inventoryRoutes(app: FastifyInstance): Promise<void> {
  app.post('/inventory/scan', async (req, reply) => {
    const body = scanBodySchema.parse(req.body);
    const result = await scanAndAdd(req.supabase, body);
    return reply.code(result.created ? 201 : 200).send(
      success(
        {
          product: result.product,
          inventory: result.inventory,
          movement: result.movement,
        },
        { created: result.created }
      )
    );
  });

  app.get('/inventory', async (req, reply) => {
    const query = listInventoryQuerySchema.parse(req.query);
    const items = await listInventory(req.supabase, query);
    return reply.send(success(items, { count: items.length }));
  });

  app.get('/inventory/:id', async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const item = await getItemView(req.supabase, id);
    return reply.send(success(item));
  });

  app.post('/inventory/:id/consume', async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const body = consumeBodySchema.parse(req.body);
    const result = await consumeItem(req.supabase, id, body);
    return reply.send(success(result));
  });

  app.post('/inventory/:id/broken', async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const body = brokenBodySchema.parse(req.body);
    const result = await markBroken(req.supabase, id, body);
    return reply.send(success(result));
  });

  app.patch('/inventory/:id', async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const body = patchInventorySchema.parse(req.body);
    const result = await patchItem(req.supabase, id, body);
    return reply.send(success(result));
  });

  app.get('/inventory/:id/movements', async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const movements = await getMovementsForItem(req.supabase, id);
    return reply.send(success(movements, { count: movements.length }));
  });

  app.get('/shopping-list', async (req, reply) => {
    const list = await shoppingList(req.supabase);
    return reply.send(success(list, { count: list.length }));
  });
}
