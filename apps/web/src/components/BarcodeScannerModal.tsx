import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { useTranslation } from 'react-i18next';
import { Camera, X, Barcode, CheckCircle2 } from 'lucide-react';
import { queueOrExecuteMutation, type CachedCatalogGame } from '../db/offline-db.js';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBarcodeResolved: (code: string, matchedGameId?: number | null) => void;
  catalogGames: CachedCatalogGame[];
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onBarcodeResolved,
  catalogGames,
}) => {
  const { t } = useTranslation();
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [selectedLinkGameId, setSelectedLinkGameId] = useState<number | ''>('');
  const [linkSearch, setLinkSearch] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    return () => {
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  if (!isOpen) return null;

  const startCamera = async () => {
    setCameraError(null);
    try {
      const html5QrCode = new Html5Qrcode('barcode-reader-viewport');
      scannerRef.current = html5QrCode;
      setCameraActive(true);
      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 260, height: 140 } },
        (decodedText) => {
          html5QrCode.stop().catch(() => {});
          setCameraActive(false);
          handleLookupCode(decodedText);
        },
        () => {}
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(String(err));
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current && scannerRef.current.isScanning) {
      await scannerRef.current.stop().catch(() => {});
    }
    setCameraActive(false);
  };

  const handleLookupCode = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setScannedCode(clean);
    try {
      const res = await fetch(`/api/v1/metadata/barcode/${encodeURIComponent(clean)}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.found && data.gameId) {
          onBarcodeResolved(clean, data.gameId);
          onClose();
          return;
        }
      }
    } catch {
      // Offline or not found: keep modal open so user can link or continue with scannedCode
    }
  };

  const handleLinkBarcodeToGame = async () => {
    if (!scannedCode || !selectedLinkGameId) return;
    const linkPayload = {
      barcode: scannedCode,
      gameId: Number(selectedLinkGameId),
    };
    if (!navigator.onLine) {
      await queueOrExecuteMutation('LINK_BARCODE', linkPayload);
    } else {
      try {
        const res = await fetch('/api/v1/metadata/barcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(linkPayload),
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error('Barcode link failed');
      } catch {
        await queueOrExecuteMutation('LINK_BARCODE', linkPayload);
      }
    }
    onBarcodeResolved(scannedCode, Number(selectedLinkGameId));
    onClose();
  };

  const sortedGames = [...catalogGames].sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  );

  const filteredGames = linkSearch.trim()
    ? sortedGames
        .filter(
          (g) =>
            g.title.toLowerCase().includes(linkSearch.toLowerCase()) ||
            (g.shortCode?.toLowerCase().includes(linkSearch.toLowerCase()) ?? false)
        )
        .slice(0, 50)
    : sortedGames.slice(0, 50);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-lg font-semibold text-white">
            <Barcode className="h-5 w-5 text-indigo-400" />
            <span>{t('barcodeModal.title')}</span>
          </div>
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div
            id="barcode-reader-viewport"
            className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950"
            style={{ minHeight: cameraActive ? 220 : 0 }}
          />

          {cameraError && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              {cameraError}
            </div>
          )}

          <div className="flex gap-2">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
              >
                <Camera className="h-4 w-4" />
                {t('barcodeModal.startCamera')}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-500"
              >
                {t('barcodeModal.stopCamera')}
              </button>
            )}
          </div>

          <div className="border-t border-slate-800 pt-4">
            <label className="block text-xs font-medium text-slate-400">
              {t('barcodeModal.manualPrompt')}
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="45496420598 / 045496590420"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleLookupCode(manualCode)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
              >
                {t('barcodeModal.lookupBtn')}
              </button>
            </div>
          </div>

          {scannedCode && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-3.5 space-y-2.5">
              <div className="text-xs font-medium text-indigo-300">
                EAN/UPC: <span className="font-mono text-white">{scannedCode}</span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  placeholder={t('storeMode.searchPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-3 pr-8 py-1.5 text-xs text-white"
                />
                {linkSearch && (
                  <button
                    type="button"
                    onClick={() => setLinkSearch('')}
                    className="absolute right-2 top-1.5 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <select
                value={selectedLinkGameId}
                onChange={(e) => setSelectedLinkGameId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="">-- {t('fields.title')} --</option>
                {filteredGames.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} {g.shortCode ? `(${g.shortCode})` : ''}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!selectedLinkGameId}
                  onClick={handleLinkBarcodeToGame}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {t('barcodeModal.linkToGame')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBarcodeResolved(scannedCode, null);
                    onClose();
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  {t('forms.addCollectionItem')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
