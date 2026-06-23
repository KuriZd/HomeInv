'use client';

import { useEffect, useState } from 'react';
import { Nav } from '@/components/nav';
import { apiFetch } from '@/lib/api';
import type { Location } from '@/lib/types';

export default function LocationsPage() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function reload() {
    setLoading(true);
    try {
      const { data } = await apiFetch<Location[]>('/locations');
      setLocations(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch<Location>('/locations', {
        method: 'POST',
        body: { name: name.trim() },
      });
      setName('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="mb-4 text-xl font-bold">Ubicaciones</h1>

        <form onSubmit={onSubmit} className="card mb-4 flex gap-2">
          <input
            type="text"
            className="input"
            placeholder="Nueva ubicación (ej. Despensa)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={submitting || !name.trim()}>
            {submitting ? 'Guardando...' : 'Agregar'}
          </button>
        </form>

        {error ? (
          <div className="card mb-4 border-red-200 bg-red-50 text-red-700">{error}</div>
        ) : null}

        {loading ? (
          <p className="text-sm text-slate-500">Cargando...</p>
        ) : locations.length === 0 ? (
          <div className="card text-center text-slate-500">Sin ubicaciones aún.</div>
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {locations.map((l) => (
              <li key={l.id} className="card">
                <h3 className="font-medium">{l.name}</h3>
                {l.description ? (
                  <p className="text-sm text-slate-500">{l.description}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
