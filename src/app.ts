import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { ZodError } from 'zod';
import { env } from './config/env';
import { authPreHandler } from './middleware/auth';
import { AppError } from './utils/errors';
import { failure, success } from './utils/response';
import { inventoryRoutes } from './modules/inventory/inventory.routes';
import { locationsRoutes } from './modules/locations/locations.routes';
import { productsRoutes } from './modules/products/products.routes';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
      transport:
        env.NODE_ENV === 'development'
          ? { target: 'pino-pretty', options: { colorize: true } }
          : undefined,
    },
  });

  const corsOrigin =
    env.CORS_ORIGIN === '*'
      ? true
      : env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);

  await app.register(cors, {
    origin: corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.get('/health', async () => {
    return success({
      status: 'ok',
      service: 'inventario-casa-api',
      timestamp: new Date().toISOString(),
    });
  });

  // Protected routes: require valid Supabase JWT
  await app.register(async (instance) => {
    instance.addHook('preHandler', authPreHandler);
    await instance.register(productsRoutes);
    await instance.register(locationsRoutes);
    await instance.register(inventoryRoutes);
  });

  app.setNotFoundHandler((req, reply) => {
    reply
      .code(404)
      .send(failure(`Route ${req.method} ${req.url} not found`, 'ROUTE_NOT_FOUND'));
  });

  app.setErrorHandler((error, req, reply) => {
    if (error instanceof ZodError) {
      req.log.warn({ err: error.flatten() }, 'Validation failed');
      return reply
        .code(400)
        .send(failure('Validation failed', 'VALIDATION_ERROR', error.flatten()));
    }

    if (error instanceof AppError) {
      const level = error.statusCode >= 500 ? 'error' : 'warn';
      req.log[level]({ err: error }, error.message);
      return reply
        .code(error.statusCode)
        .send(failure(error.message, error.code, error.details));
    }

    req.log.error({ err: error }, 'Unhandled error');
    const statusCode = typeof error.statusCode === 'number' ? error.statusCode : 500;
    return reply
      .code(statusCode)
      .send(
        failure(
          statusCode >= 500 ? 'Internal server error' : error.message,
          statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'
        )
      );
  });

  return app;
}
