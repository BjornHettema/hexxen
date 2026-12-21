import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { CoasterShape } from '../lib/types.ts';
import { MAX_COASTER_PHOTO_LEN } from '../lib/artCatalog.ts';
import { useT } from '../i18n/index.ts';
import { Segmented } from './ui.tsx';
import { Sheet } from './Sheet.tsx';

const STAGE_SIZE = 240;
const EXPORT_SIZE = 256;
const SQUARE_RADIUS_RATIO = 0.18;

function drawRoundedRectPath(g: CanvasRenderingContext2D, size: number, r: number): void {
  g.beginPath();
  g.moveTo(r, 0);
  g.lineTo(size - r, 0);
  g.quadraticCurveTo(size, 0, size, r);
  g.lineTo(size, size - r);
  g.quadraticCurveTo(size, size, size - r, size);
  g.lineTo(r, size);
  g.quadraticCurveTo(0, size, 0, size - r);
  g.lineTo(0, r);
  g.quadraticCurveTo(0, 0, r, 0);
  g.closePath();
}

function encodeCoaster(
  img: HTMLImageElement,
  shape: CoasterShape,
  offsetX: number,
  offsetY: number,
  zoom: number,
  rotationDeg: number,
): string {
  const render = (outSize: number): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = outSize;
    c.height = outSize;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, outSize, outSize);
    if (shape === 'circle') {
      g.beginPath();
      g.arc(outSize / 2, outSize / 2, outSize / 2 - 2, 0, Math.PI * 2);
      g.closePath();
    } else {
      drawRoundedRectPath(g, outSize, Math.round(outSize * SQUARE_RADIUS_RATIO));
    }
    g.save();
    g.clip();
    g.fillStyle = '#291e15';
    g.fillRect(0, 0, outSize, outSize);

    const rotRad = (rotationDeg * Math.PI) / 180;
    const rotated = rotationDeg % 180 !== 0;
    const natW = rotated ? img.naturalHeight : img.naturalWidth;
    const natH = rotated ? img.naturalWidth : img.naturalHeight;
    const baseScale = outSize / Math.max(1, Math.min(natW, natH));
    const scale = baseScale * zoom;
    const ratio = outSize / STAGE_SIZE;

    g.translate(outSize / 2 + offsetX * ratio, outSize / 2 + offsetY * ratio);
    g.rotate(rotRad);
    g.drawImage(img, (-img.naturalWidth * scale) / 2, (-img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale);
    g.restore();
    return c;
  };

  for (const size of [EXPORT_SIZE, 192, 160]) {
    const c = render(size);
    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const q of [0.82, 0.68, 0.54, 0.42]) {
        const url = c.toDataURL(mime, q);
        if (url.startsWith(`data:${mime};base64,`) && url.length <= MAX_COASTER_PHOTO_LEN) return url;
      }
    }
  }
  return render(144).toDataURL('image/jpeg', 0.4);
}

export function CoasterCropSheet({
  open,
  file,
  initialShape = 'circle',
  onSave,
  onClose,
}: {
  open: boolean;
  file: File | null;
  initialShape?: CoasterShape;
  onSave: (dataUrl: string, shape: CoasterShape) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [src, setSrc] = useState<string | null>(null);
  const [shape, setShape] = useState<CoasterShape>(initialShape);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ id: number; startX: number; startY: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!open || !file) {
      setSrc(null);
      setReady(false);
      return;
    }
    const url = URL.createObjectURL(file);
    setSrc(url);
    setShape(initialShape);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setReady(false);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [open, file, initialShape]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, ox: offset.x, oy: offset.y };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    const limit = STAGE_SIZE * 0.75 * zoom;
    const x = Math.max(-limit, Math.min(limit, d.ox + (e.clientX - d.startX)));
    const y = Math.max(-limit, Math.min(limit, d.oy + (e.clientY - d.startY)));
    setOffset({ x, y });
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
  };

  const save = () => {
    const img = imgRef.current;
    if (!img || !ready) return;
    const dataUrl = encodeCoaster(img, shape, offset.x, offset.y, zoom, rotation);
    onSave(dataUrl, shape);
  };

  const rotated = rotation % 180 !== 0;
  const imgStyle = imgRef.current && ready
    ? (() => {
        const natW = rotated ? imgRef.current.naturalHeight : imgRef.current.naturalWidth;
        const natH = rotated ? imgRef.current.naturalWidth : imgRef.current.naturalHeight;
        const baseScale = STAGE_SIZE / Math.max(1, Math.min(natW, natH));
        const scale = baseScale * zoom;
        return {
          width: `${imgRef.current.naturalWidth * scale}px`,
          height: `${imgRef.current.naturalHeight * scale}px`,
          transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg)`,
        };
      })()
    : undefined;

  return (
    <Sheet open={open} onClose={onClose} title={t('coaster.photoTitle')}>
      <div className="stack">
        <Segmented
          label={t('coaster.shape')}
          value={shape}
          onChange={setShape}
          options={[
            { value: 'circle', label: t('coaster.shape.circle') },
            { value: 'roundedSquare', label: t('coaster.shape.roundedSquare') },
          ]}
        />
        <div
          className={`coaster-crop-stage ${shape}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {src && (
            <img
              ref={imgRef}
              src={src}
              alt=""
              className="coaster-crop-img"
              style={imgStyle}
              draggable={false}
              onLoad={() => setReady(true)}
            />
          )}
          <div className={`coaster-crop-mask ${shape}`} aria-hidden="true" />
        </div>
        <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
          {t('coaster.cropHint')}
        </p>
        <div className="row" style={{ alignItems: 'center', gap: 10 }}>
          <label className="small muted" htmlFor="coaster-zoom">
            {t('coaster.zoom')}
          </label>
          <input
            id="coaster-zoom"
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{ flex: 1 }}
          />
          <button
            type="button"
            className="btn small"
            onClick={() => setRotation((r) => (r + 90) % 360)}
          >
            {t('coaster.rotate')}
          </button>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn primary" disabled={!ready} onClick={save}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
