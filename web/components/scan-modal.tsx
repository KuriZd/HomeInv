'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BarcodeScanner } from '@/components/barcode-scanner';
import { apiFetch, ApiError } from '@/lib/api';
import type { InventoryMovement, InventoryView, Location, Product } from '@/lib/types';

type Step = 'scan' | 'manual' | 'form' | 'created';

interface ScanSuccess {
  product: Product;
  inventory: InventoryView;
  movement: InventoryMovement;
}

interface ScanModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (result: ScanSuccess) => void;
}

export function ScanModal({ open, onClose, onCreated }: ScanModalProps) {
  const [step, setStep] = useState<Step>('scan');
  const [barcode, setBarcode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [result, setResult] = useState<ScanSuccess | null>(null);
  const [useCamera, setUseCamera] = useState(false);

  const [quantity, setQuantity] = useState(1);
  const [unit, setUnit] = useState('pieza');
  const [locationName, setLocationName] = useState('Despensa');
  const [minQuantity, setMinQuantity] = useState(1);
  const [expirationDate, setExpirationDate] = useState('');
  const [notes, setNotes] = useState('');

  const [manualName, setManualName] = useState('');
  const [manualBrand, setManualBrand] = useState('');
  const [manualCategory, setManualCategory] = useState('');
  const [manualImage, setManualImage] = useState('');
  const [busy, setBusy] = useState(false);

  const [preview, setPreview] = useState<Product | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewMissing, setPreviewMissing] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    apiFetch<Location[]>('/locations')
      .then(({ data }) => setLocations(data))
      .catch(() => undefined);
  }, [open]);

  useEffect(() => {
    if (open && step === 'scan') {
      barcodeInputRef.current?.focus();
    }
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  useEffect(() => {
    if (step !== 'form' || !barcode) {
      setPreview(null);
      setPreviewMissing(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewMissing(false);
    setPreview(null);

    apiFetch<Product>(`/products/barcode/${encodeURIComponent(barcode)}`)
      .then(({ data }) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === 'NOT_FOUND') {
          setPreviewMissing(true);
        } else {
          console.warn('[scan-modal] preview lookup failed:', err);
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [step, barcode]);

  const reset = useCallback(() => {
    setBarcode('');
    setQuantity(1);
    setUnit('pieza');
    setLocationName('Despensa');
    setMinQuantity(1);
    setExpirationDate('');
    setNotes('');
    setManualName('');
    setManualBrand('');
    setManualCategory('');
    setManualImage('');
    setResult(null);
    setError(null);
    setStep('scan');
    setUseCamera(false);
  }, []);

  function handleClose() {
    reset();
    onClose();
  }

  const handleDetected = useCallback(
    (code: string) => {
      if (busy || step !== 'scan') return;
      setBarcode(code.trim());
      setUseCamera(false);
      setStep('form');
    },
    [busy, step]
  );

  function submitBarcode(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = barcode.trim();
    if (!trimmed) return;
    setBarcode(trimmed);
    setStep('form');
  }

  async function submitScan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    try {
      const { data } = await apiFetch<ScanSuccess>('/inventory/scan', {
        method: 'POST',
        body: {
          barcode,
          quantity,
          unit,
          location: locationName,
          min_quantity: minQuantity,
          expiration_date: expirationDate || null,
          notes,
        },
      });
      setResult(data);
      setStep('created');
      onCreated?.(data);
    } catch (err) {
      console.error('[scan-modal] submit failed:', err);
      if (err instanceof ApiError && err.code === 'NOT_FOUND') {
        setStep('manual');
      } else {
        setError(err instanceof Error ? err.message : 'Error desconocido');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitManualAndRetry(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    try {
      await apiFetch<Product>('/products', {
        method: 'POST',
        body: {
          barcode,
          name: manualName,
          brand: manualBrand || null,
          category: manualCategory || null,
          image_url: manualImage || null,
        },
      });

      const { data } = await apiFetch<ScanSuccess>('/inventory/scan', {
        method: 'POST',
        body: {
          barcode,
          quantity,
          unit,
          location: locationName,
          min_quantity: minQuantity,
          expiration_date: expirationDate || null,
          notes,
        },
      });
      setResult(data);
      setStep('created');
      onCreated?.(data);
    } catch (err) {
      console.error('[scan-modal] manual submit failed:', err);
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 px-4 py-6 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="text-lg font-semibold text-slate-900">
            {step === 'scan' && 'Escanear producto'}
            {step === 'form' && 'Agregar al inventario'}
            {step === 'manual' && 'Captura manual'}
            {step === 'created' && '¡Listo!'}
          </h2>
          <button
            type="button"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={handleClose}
            disabled={busy}
            aria-label="Cerrar"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
              <path d="M15.78 4.22a.75.75 0 010 1.06L11.06 10l4.72 4.72a.75.75 0 11-1.06 1.06L10 11.06l-4.72 4.72a.75.75 0 01-1.06-1.06L8.94 10 4.22 5.28a.75.75 0 011.06-1.06L10 8.94l4.72-4.72a.75.75 0 011.06 0z" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 p-5">
          {step === 'scan' ? (
            <div className="space-y-4">
              <form onSubmit={submitBarcode} className="space-y-2">
                <label className="label" htmlFor="modal-barcode">
                  Código de barras
                </label>
                <div className="flex gap-2">
                  <input
                    id="modal-barcode"
                    ref={barcodeInputRef}
                    type="text"
                    className="input"
                    inputMode="numeric"
                    placeholder="7501234567890"
                    autoFocus
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={!barcode.trim()}
                  >
                    Siguiente
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  Dispara tu lector USB/Bluetooth — el Enter automático avanza al
                  siguiente paso.
                </p>
              </form>

              <div className="border-t border-slate-200 pt-3">
                {useCamera ? (
                  <div className="space-y-2">
                    <BarcodeScanner onDetected={handleDetected} />
                    <button
                      type="button"
                      className="btn-secondary w-full"
                      onClick={() => setUseCamera(false)}
                    >
                      Cerrar cámara
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary w-full"
                    onClick={() => setUseCamera(true)}
                  >
                    📷 Usar cámara del dispositivo
                  </button>
                )}
              </div>
            </div>
          ) : null}

          {step === 'form' ? (
            <form onSubmit={submitScan} className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                {preview?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={preview.image_url}
                    alt=""
                    className="h-14 w-14 flex-none rounded-md border border-slate-200 bg-white object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 flex-none items-center justify-center rounded-md bg-slate-100 text-2xl text-slate-400">
                    📦
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-xs text-slate-500">{barcode}</p>
                  {previewLoading ? (
                    <p className="text-sm text-slate-500">Buscando producto...</p>
                  ) : preview ? (
                    <>
                      <p className="truncate text-sm font-medium text-slate-900">
                        {preview.name ?? '(sin nombre)'}
                      </p>
                      {preview.brand ? (
                        <p className="truncate text-xs text-slate-500">{preview.brand}</p>
                      ) : null}
                    </>
                  ) : previewMissing ? (
                    <p className="text-sm text-amber-700">
                      Producto desconocido — al guardar se te pedirá capturarlo.
                    </p>
                  ) : (
                    <p className="text-sm text-slate-500">—</p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Cantidad</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="input"
                    value={quantity}
                    onChange={(e) => setQuantity(parseFloat(e.target.value) || 1)}
                    required
                  />
                </div>
                <div>
                  <label className="label">Unidad</label>
                  <input
                    type="text"
                    className="input"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="label">Ubicación</label>
                <input
                  list="modal-locations"
                  type="text"
                  className="input"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  required
                />
                <datalist id="modal-locations">
                  {locations.map((l) => (
                    <option key={l.id} value={l.name} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Mínimo deseado</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="input"
                    value={minQuantity}
                    onChange={(e) => setMinQuantity(parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div>
                  <label className="label">Caducidad</label>
                  <input
                    type="date"
                    className="input"
                    value={expirationDate}
                    onChange={(e) => setExpirationDate(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="label">Notas</label>
                <textarea
                  className="input"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              {error ? (
                <div className="rounded-md border border-red-300 bg-red-50 px-3 py-3 text-sm text-red-800">
                  <strong className="block font-semibold">No se pudo guardar:</strong>
                  {error}
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setStep('scan')}
                  disabled={busy}
                >
                  ← Cambiar código
                </button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? 'Guardando...' : 'Agregar al inventario'}
                </button>
              </div>
            </form>
          ) : null}

          {step === 'manual' ? (
            <form onSubmit={submitManualAndRetry} className="space-y-4">
              <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                No se encontró este código en Open Food Facts. Captura los datos
                manualmente y se guardará en tu catálogo.
              </div>
              <div>
                <label className="label">Código</label>
                <p className="font-mono text-sm text-slate-700">{barcode}</p>
              </div>
              <div>
                <label className="label">Nombre *</label>
                <input
                  type="text"
                  className="input"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Marca</label>
                  <input
                    type="text"
                    className="input"
                    value={manualBrand}
                    onChange={(e) => setManualBrand(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Categoría</label>
                  <input
                    type="text"
                    className="input"
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="label">URL de imagen</label>
                <input
                  type="url"
                  className="input"
                  value={manualImage}
                  onChange={(e) => setManualImage(e.target.value)}
                />
              </div>
              {error ? (
                <div className="rounded-md border border-red-300 bg-red-50 px-3 py-3 text-sm text-red-800">
                  <strong className="block font-semibold">Error:</strong>
                  {error}
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setStep('form')}
                  disabled={busy}
                >
                  ← Atrás
                </button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? 'Guardando...' : 'Crear y agregar'}
                </button>
              </div>
            </form>
          ) : null}

          {step === 'created' && result ? (
            <div className="space-y-4">
              <div className="rounded-md bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
                ✅ <strong>{result.inventory.name}</strong> agregado (
                {result.inventory.quantity} {result.inventory.unit ?? 'pieza'}) en{' '}
                {result.inventory.location ?? '—'}
              </div>
              <div className="flex gap-2">
                <button className="btn-primary flex-1" onClick={reset}>
                  Escanear otro
                </button>
                <button className="btn-secondary flex-1" onClick={handleClose}>
                  Cerrar
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
