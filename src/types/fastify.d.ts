import type { SupabaseClient } from '@supabase/supabase-js';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthenticatedUser;
    supabase: SupabaseClient;
  }
}
