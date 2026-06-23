'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Nav } from '@/components/nav';
import { StatusBadge } from '@/components/status-badge';
import { apiFetch } from '@/lib/api';
import type { InventoryMovement, InventoryStatus, InventoryView } from '@/lib/types';

const MOVEMENT_LABEL: Record<string, string> = {
  add: 'Reposición',
  purchase: 'Compra',
  consume: 'Consumo',
  adjust: 'Ajuste',
  broken: 'Roto',
  expired: 'Caducado',
  discarded: 'Descartado',
  manual_update: 'Actualización',
};

interface DetailPageProps {
  params: { id: string };
}

export default function DetailPage({ params }: DetailPageProps) {
  const router = useRouter();
  const { id } = params;

  const [item, setItem] = useState<InventoryView | null>(null);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [consumeQty, setConsumeQty] = useState(1);
  const [consumeNote, setConsumeNote] = useState('');
  const [brokenNote, setBrokenNote] = useState('');

  const [editQty, setEditQty] = useState(0);
  const [editMin, setEditMin] = useState(0);
  const [editLocation, setEditLocation] = useState('');
  const [editExp, setEditExp] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<InventoryStatus>('available');

  async function reload() {
    setError(null);
    try {
      const [itemRes, movementsRes] = await Promise.all([
        apiFetch<InventoryView>(`/inventory/${id}`),
        apiFetch<InventoryMovement[]>(`/inventory/${id}/movements`),
      ]);
      setItem(itemRes.data);
      setMovements(movementsRes.data);
      setEditQty(itemRes.data.quantity);
      setEditMin(itemRes.data.min_quantity ?? 0);
      setEditLocation(itemRes.data.location ?? '');
      setEditExp(itemRes.data.expiration_date ?? '');
      setEditNotes(itemRes.data.notes ?? '');
      setEditStatus(itemRes.data.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, [id]);

  async function doConsume() {
    setBusy(true);
    try {
      await apiFetch(`/inventory/${id}/consume`, {
        method: 'POST',
        body: { quantity: consumeQty, note: consumeNote },
      });
      setConsumeNote('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function doBroken() {
    if (!confirm('¿Marcar como roto? Esto no se puede consumir después.')) return;
    setBusy(true);
    try {
      await apiFetch(`/inventory/${id}/broken`, {
        method: 'POST',
        body: { note: brokenNote },
      });
      setBrokenNote('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function doPatch(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body: Record<string, unknown> = {};
      if (item) {
        if (editQty !== item.quantity) body.quantity = editQty;
        if (editMin !== (item.min_quantity ?? 0)) body.min_quantity = editMin;
        if (editLocation && editLocation !== item.location) body.location = editLocation;
        if (editExp !== (item.expiration_date ?? '')) body.expiration_date = editExp || null;
        if (editNotes !== (item.notes ?? '')) body.notes = editNotes;
        if (editStatus !== item.status) body.status = editStatus;
      }
      if (Object.keys(body).length === 0) {
        setBusy(false);
        return;
      }
      await apiFetch(`/inventory/${id}`, { method: 'PATCH', body });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <>
        <Nav />
        <main className="mx-auto max-w-3xl px-4 py-6">
          <p className="text-sm text-slate-500">Cargando...</p>
        </main>
      </>
    );
  }

  if (!item) {
    return (
      <>
        <Nav />
        <main className="mx-auto max-w-3xl px-4 py-6">
          <div className="card border-red-200 bg-red-50 text-red-700">
            {error ?? 'No encontrado.'}
          </div>
          <button className="btn-secondary mt-4" onClick={() => router.push('/')}>
            ← Volver al inventario
          </button>
        </main>
      </>
    );
  }

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-3xl px-4 py-6 space-y-4">
        <Link href="/" className="text-sm text-brand-600 hover:underline">
          ← Inventario
        </Link>

        <div className="card flex items-start gap-4">
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.image_url}
              alt=""
              className="h-24 w-24 flex-none rounded-lg border border-slate-200 object-cover"
            />
          ) : (
            <div className="flex h-24 w-24 flex-none items-center justify-center rounded-lg bg-slate-100 text-3xl text-slate-400">
              📦
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-xl font-bold">{item.name ?? '(sin nombre)'}</h1>
              <StatusBadge status={item.status} />
            </div>
            {item.brand ? <p className="text-slate-500">{item.brand}</p> : null}
            <p className="mt-1 font-mono text-xs text-slate-500">{item.barcode}</p>
            <p className="mt-2">
              <strong className="text-3xl">{item.quantity}</strong>{' '}
              <span className="text-slate-500">{item.unit ?? 'pieza'}</span>
              {' · '}
              <span className="text-slate-500">📍 {item.location ?? '—'}</span>
            </p>
          </div>
        </div>

        {error ? (
          <div className="card border-red-200 bg-red-50 text-red-700">{error}</div>
        ) : null}

        <div className="card space-y-3">
          <h2 className="font-semibold">Consumir</h2>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-24">
              <label className="label">Cantidad</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="input"
                value={consumeQty}
                onChange={(e) => setConsumeQty(parseFloat(e.target.value) || 1)}
              />
            </div>
            <div className="min-w-[150px] flex-1">
              <label className="label">Nota</label>
              <input
                type="text"
                className="input"
                placeholder="Opcional"
                value={consumeNote}
                onChange={(e) => setConsumeNote(e.target.value)}
              />
            </div>
            <button
              className="btn-primary"
              onClick={doConsume}
              disabled={busy || item.quantity <= 0}
            >
              Consumir
            </button>
          </div>
        </div>

        <div className="card space-y-3">
          <h2 className="font-semibold text-red-700">Marcar como roto</h2>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[150px] flex-1">
              <label className="label">Nota</label>
              <input
                type="text"
                className="input"
                placeholder="Se rompió el envase..."
                value={brokenNote}
                onChange={(e) => setBrokenNote(e.target.value)}
              />
            </div>
            <button className="btn-danger" onClick={doBroken} disabled={busy}>
              Romper
            </button>
          </div>
        </div>

        <form onSubmit={doPatch} className="card space-y-3">
          <h2 className="font-semibold">Editar</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Cantidad</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="input"
                value={editQty}
                onChange={(e) => setEditQty(parseFloat(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="label">Mínimo</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="input"
                value={editMin}
                onChange={(e) => setEditMin(parseFloat(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="label">Ubicación</label>
              <input
                type="text"
                className="input"
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Caducidad</label>
              <input
                type="date"
                className="input"
                value={editExp}
                onChange={(e) => setEditExp(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="label">Estado</label>
            <select
              className="input"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as InventoryStatus)}
            >
              <option value="available">Disponible</option>
              <option value="out_of_stock">Agotado</option>
              <option value="broken">Roto</option>
              <option value="expired">Caducado</option>
              <option value="discarded">Descartado</option>
            </select>
          </div>
          <div>
            <label className="label">Notas</label>
            <textarea
              className="input"
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            Guardar cambios
          </button>
        </form>

        <div className="card">
          <h2 className="mb-3 font-semibold">Historial</h2>
          {movements.length === 0 ? (
            <p className="text-sm text-slate-500">Sin movimientos registrados.</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <p className="text-sm font-medium">
                      {MOVEMENT_LABEL[m.movement_type] ?? m.movement_type}
                    </p>
                    {m.note ? (
                      <p className="text-xs text-slate-500">{m.note}</p>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-mono">
                      {m.quantity > 0 ? '+' : ''}
                      {m.quantity}
                    </p>
                    <p className="text-xs text-slate-400">
                      {new Date(m.created_at).toLocaleString('es-MX')}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}
