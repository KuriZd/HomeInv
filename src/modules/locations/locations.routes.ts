import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { success } from '../../utils/response';
import { findOrCreateLocation, listLocations } from './locations.service';

const createLocationSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

export async function locationsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/locations', async (req, reply) => {
    const locations = await listLocations(req.supabase);
    return reply.send(success(locations));
  });

  app.post('/locations', async (req, reply) => {
    const { name } = createLocationSchema.parse(req.body);
    const location = await findOrCreateLocation(req.supabase, name);
    return reply.code(201).send(success(location));
  });
}
