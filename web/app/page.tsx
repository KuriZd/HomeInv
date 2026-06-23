'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Nav } from '@/components/nav';
import { ScanModal } from '@/components/scan-modal';
import { StatusBadge } from '@/components/status-badge';
import { apiFetch } from '@/lib/api';
import type { InventoryStatus, InventoryView } from '@/lib/types';

const STATUS_OPTIONS: { value: '' | InventoryStatus; label: string }[] = [
  { value: '', label: 'Todos los estados' },
  { value: 'available', label: 'Disponibles' },
  { value: 'out_of_stock', label: 'Agotados' },
  { value: 'broken', label: 'Rotos' },
  { value: 'expired', label: 'Caducados' },
  { value: 'discarded', label: 'Descartados' },
];

export default function HomePage() {
  const [items, setItems] = useState<InventoryView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'' | InventoryStatus>('');
  const [location, setLocation] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [search, setSearch] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    apiFetch<InventoryView[]>('/inventory', {
      query: {
        status: status || undefined,
        location: location || undefined,
        lowStock: lowStock ? 'true' : undefined,
      },
    })
      .then(({ data }) => {
        if (!cancelled) setItems(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, location, lowStock, reloadTick]);

  const filtered = useMemo(() => {
    if (!search) return items;
    const term = search.toLowerCase();
    return items.filter(
      (i) =>
        (i.name?.toLowerCase().includes(term) ?? false) ||
        (i.brand?.toLowerCase().includes(term) ?? false) ||
        i.barcode.includes(term)
    );
  }, [items, search]);

  const handleCreated = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-slate-900">Inventario</h1>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setScanOpen(true)}
          >
            + Escanear
          </button>
        </div>

        <div className="card mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            className="input"
            placeholder="Buscar nombre, marca o código..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <input
            type="text"
            className="input"
            placeholder="Ubicación"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          <select
            className="input"
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | InventoryStatus)}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={lowStock}
              onChange={(e) => setLowStock(e.target.checked)}
              className="h-4 w-4"
            />
            Stock bajo
          </label>
        </div>

        {error ? (
          <div className="card border-red-200 bg-red-50 text-red-700">
            {error}
          </div>
        ) : null}

        {loading ? (
          <p className="text-sm text-slate-500">Cargando...</p>
        ) : filtered.length === 0 ? (
          <div className="card text-center text-slate-500">
            <p>Sin resultados.</p>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="mt-2 inline-block text-brand-600 hover:underline"
            >
              Escanea tu primer producto
            </button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filtered.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/inventory/${item.id}`}
                  className="card flex items-start gap-3 transition hover:border-brand-300 hover:shadow-md"
                >
                  {item.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.image_url}
                      alt=""
                      className="h-16 w-16 flex-none rounded-md border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 flex-none items-center justify-center rounded-md bg-slate-100 text-slate-400">
                      📦
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate font-medium text-slate-900">
                        {item.name ?? '(sin nombre)'}
                      </h3>
                      <StatusBadge status={item.status} />
                    </div>
                    {item.brand ? (
                      <p className="truncate text-sm text-slate-500">{item.brand}</p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>
                        <strong className="text-slate-700">{item.quantity}</strong>{' '}
                        {item.unit ?? 'pieza'}
                      </span>
                      {item.location ? <span>📍 {item.location}</span> : null}
                      <span className="font-mono">{item.barcode}</span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>

      <ScanModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onCreated={handleCreated}
      />
    </>
  );
}
