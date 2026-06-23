import type { FastifyReply, FastifyRequest } from 'fastify';
import { getUserSupabaseClient, supabaseAdmin } from '../config/supabase';
import { AppError } from '../utils/errors';

const BEARER_PREFIX = 'Bearer ';

export async function authPreHandler(
  req: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith(BEARER_PREFIX)) {
    throw new AppError(
      'Missing or invalid Authorization header. Expected: Bearer <jwt>',
      401,
      'UNAUTHORIZED'
    );
  }

  const accessToken = header.slice(BEARER_PREFIX.length).trim();
  if (!accessToken) {
    throw new AppError('Empty bearer token', 401, 'UNAUTHORIZED');
  }

  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data?.user) {
    throw new AppError(
      'Invalid or expired token',
      401,
      'UNAUTHORIZED',
      error ? { reason: error.message } : undefined
    );
  }

  req.user = {
    id: data.user.id,
    email: data.user.email ?? null,
  };
  req.supabase = getUserSupabaseClient(accessToken);
}
