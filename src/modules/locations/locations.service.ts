import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, NotFoundError, ValidationError } from '../../utils/errors';

export interface LocationRow {
  id: string;
  name: string;
  description: string | null;
}

export async function listLocations(client: SupabaseClient): Promise<LocationRow[]> {
  const { data, error } = await client
    .from('locations')
    .select('*')
    .order('name', { ascending: true });

  if (error) {
    throw new AppError(`Failed to query locations: ${error.message}`, 500, 'DB_ERROR');
  }
  return (data ?? []) as LocationRow[];
}

export async function findLocationByName(
  client: SupabaseClient,
  name: string
): Promise<LocationRow | null> {
  const { data, error } = await client
    .from('locations')
    .select('*')
    .ilike('name', name)
    .maybeSingle();

  if (error) {
    throw new AppError(`Failed to query locations: ${error.message}`, 500, 'DB_ERROR');
  }
  return (data as LocationRow | null) ?? null;
}

export async function findLocationById(
  client: SupabaseClient,
  id: string
): Promise<LocationRow | null> {
  const { data, error } = await client
    .from('locations')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new AppError(`Failed to query locations: ${error.message}`, 500, 'DB_ERROR');
  }
  return (data as LocationRow | null) ?? null;
}

export async function findOrCreateLocation(
  client: SupabaseClient,
  name: string
): Promise<LocationRow> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new ValidationError('Location name cannot be empty');
  }

  const existing = await findLocationByName(client, trimmed);
  if (existing) return existing;

  const { data, error } = await client
    .from('locations')
    .insert({ name: trimmed })
    .select('*')
    .single();

  if (error) {
    throw new AppError(`Failed to create location: ${error.message}`, 500, 'DB_ERROR');
  }
  return data as LocationRow;
}

export async function requireLocationById(
  client: SupabaseClient,
  id: string
): Promise<LocationRow> {
  const loc = await findLocationById(client, id);
  if (!loc) throw new NotFoundError(`Location ${id} not found`);
  return loc;
}
