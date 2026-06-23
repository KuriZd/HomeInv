'use client';

import { BrowserMultiFormatReader } from '@zxing/browser';
import { useEffect, useRef, useState } from 'react';

interface BarcodeScannerProps {
  onDetected: (code: string) => void;
  paused?: boolean;
}

export function BarcodeScanner({ onDetected, paused }: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);

  useEffect(() => {
    BrowserMultiFormatReader.listVideoInputDevices()
      .then((list) => {
        setDevices(list);
        const back = list.find((d) => /back|rear|environment/i.test(d.label));
        setDeviceId((back ?? list[0])?.deviceId);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'No se pudo listar cámaras');
      });
  }, []);

  useEffect(() => {
    if (paused || !videoRef.current || !deviceId) return;

    const reader = new BrowserMultiFormatReader();
    let stopped = false;
    let controls: { stop: () => void } | null = null;

    reader
      .decodeFromVideoDevice(deviceId, videoRef.current, (result, err) => {
        if (stopped) return;
        if (result) {
          onDetected(result.getText());
        }
        // err is expected per-frame; ignore unless setup fails
        void err;
      })
      .then((c) => {
        controls = c;
        if (stopped) c.stop();
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la cámara'
        );
      });

    return () => {
      stopped = true;
      controls?.stop();
    };
  }, [deviceId, paused, onDetected]);

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-slate-300 bg-black">
        <video
          ref={videoRef}
          className="aspect-[4/3] w-full object-cover"
          playsInline
          muted
        />
      </div>
      {devices.length > 1 ? (
        <select
          className="input"
          value={deviceId ?? ''}
          onChange={(e) => setDeviceId(e.target.value)}
        >
          {devices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `Cámara ${d.deviceId.slice(0, 6)}`}
            </option>
          ))}
        </select>
      ) : null}
      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      <p className="text-xs text-slate-500">
        Apunta a un código de barras. Se detecta automáticamente.
      </p>
    </div>
  );
}
