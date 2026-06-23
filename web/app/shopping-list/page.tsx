'use client';

import { useEffect, useState } from 'react';
import { Nav } from '@/components/nav';
import { apiFetch } from '@/lib/api';
import type { ShoppingListEntry } from '@/lib/types';

export default function ShoppingListPage() {
  const [entries, setEntries] = useState<ShoppingListEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<ShoppingListEntry[]>('/shopping-list')
      .then(({ data }) => setEntries(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="mb-4 text-xl font-bold">Lista de compras</h1>

        {loading ? (
          <p className="text-sm text-slate-500">Cargando...</p>
        ) : error ? (
          <div className="card border-red-200 bg-red-50 text-red-700">{error}</div>
        ) : entries.length === 0 ? (
          <div className="card text-center text-slate-500">
            🎉 Nada por comprar. Todo está sobre el mínimo.
          </div>
        ) : (
          <ul className="space-y-2">
            {entries.map((e) => (
              <li key={e.inventory_id} className="card flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-medium text-slate-900">
                    {e.name ?? '(sin nombre)'}
                  </h3>
                  {e.brand ? (
                    <p className="truncate text-sm text-slate-500">{e.brand}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-slate-500">
                    📍 {e.location ?? '—'} · <span className="font-mono">{e.barcode}</span>
                  </p>
                </div>
                <div className="flex-none text-right text-sm">
                  <p className="text-slate-500">
                    Tienes <strong className="text-slate-700">{e.current_quantity}</strong>{' '}
                    {e.unit ?? ''}
                  </p>
                  <p className="text-slate-500">
                    Mínimo <strong>{e.min_quantity ?? 1}</strong>
                  </p>
                  <p className="mt-1 font-medium text-brand-700">
                    Comprar: {e.suggested_quantity}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
