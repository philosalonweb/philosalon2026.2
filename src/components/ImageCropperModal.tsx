/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Check,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Crop,
  Loader2,
  Move,
} from 'lucide-react';

interface ImageCropperModalProps {
  imageSrc: string;
  fileName?: string;
  onCancel: () => void;
  onApply: (croppedFile: File, previewUrl: string) => void;
}

type AspectPreset = {
  id: string;
  label: string;
  ratio: number | null; // null = original photo ratio
};

const ASPECT_PRESETS: AspectPreset[] = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '4:3', label: '4:3 Gallery', ratio: 4 / 3 },
  { id: '4:5', label: '4:5 Portrait', ratio: 4 / 5 },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9 },
];

export default function ImageCropperModal({
  imageSrc,
  fileName = 'philo_cropped.jpg',
  onCancel,
  onApply,
}: ImageCropperModalProps) {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aspectId, setAspectId] = useState<string>('4:3');
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  // Load image with CORS support (works for local blob: URLs and Cloudinary https:// URLs)
  useEffect(() => {
    let active = true;
    setLoadError(null);
    const img = new Image();
    if (!imageSrc.startsWith('blob:') && !imageSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (!active) return;
      setImgEl(img);
      setZoom(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
    };
    img.onerror = () => {
      if (!active) return;
      setLoadError(
        'Could not load this image for cropping (the external host may block editing). Pick a file from your device to crop and upload.'
      );
    };
    img.src = imageSrc;
    return () => {
      active = false;
    };
  }, [imageSrc]);

  const effectiveDimensions = useCallback(() => {
    if (!imgEl) return { w: 1200, h: 900 };
    const swapped = rotation % 180 !== 0;
    return {
      w: swapped ? imgEl.naturalHeight : imgEl.naturalWidth,
      h: swapped ? imgEl.naturalWidth : imgEl.naturalHeight,
    };
  }, [imgEl, rotation]);

  const activeRatio = (() => {
    const preset = ASPECT_PRESETS.find((p) => p.id === aspectId);
    if (preset && preset.ratio) return preset.ratio;
    const dims = effectiveDimensions();
    return dims.w / Math.max(1, dims.h);
  })();

  // Compute crop frame size inside the responsive stage
  const [stageSize, setStageSize] = useState({ w: 320, h: 320 });

  useEffect(() => {
    const updateSize = () => {
      if (!stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const cropBox = (() => {
    const pad = 20;
    const availW = Math.max(120, stageSize.w - pad * 2);
    const availH = Math.max(120, stageSize.h - pad * 2);
    let boxW = availW;
    let boxH = boxW / activeRatio;
    if (boxH > availH) {
      boxH = availH;
      boxW = boxH * activeRatio;
    }
    return { w: boxW, h: boxH };
  })();

  // Base scale so image always covers the crop box at zoom=1
  const baseCoverScale = (() => {
    const dims = effectiveDimensions();
    return Math.max(cropBox.w / dims.w, cropBox.h / dims.h);
  })();

  const clampOffset = useCallback(
    (nx: number, ny: number, targetZoom: number) => {
      const dims = effectiveDimensions();
      const dispW = dims.w * baseCoverScale * targetZoom;
      const dispH = dims.h * baseCoverScale * targetZoom;
      const maxX = Math.max(0, (dispW - cropBox.w) / 2);
      const maxY = Math.max(0, (dispH - cropBox.h) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, nx)),
        y: Math.min(maxY, Math.max(-maxY, ny)),
      };
    },
    [baseCoverScale, cropBox.h, cropBox.w, effectiveDimensions]
  );

  // Re-clamp whenever aspect ratio, rotation, zoom, or viewport changes
  useEffect(() => {
    setOffset((prev) => clampOffset(prev.x, prev.y, zoom));
  }, [zoom, aspectId, rotation, stageSize.w, stageSize.h, clampOffset]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgEl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.origX + dx, dragStartRef.current.origY + dy, zoom));
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleApplyCrop = async () => {
    if (!imgEl) return;
    setIsExporting(true);
    try {
      const maxEdge = 1600;
      let outW: number;
      let outH: number;
      if (activeRatio >= 1) {
        outW = maxEdge;
        outH = Math.round(maxEdge / activeRatio);
      } else {
        outH = maxEdge;
        outW = Math.round(maxEdge * activeRatio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, outW, outH);

      const outRatio = outW / cropBox.w;
      const totalScale = baseCoverScale * zoom * outRatio;

      ctx.save();
      ctx.translate(outW / 2 + offset.x * outRatio, outH / 2 + offset.y * outRatio);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(totalScale, totalScale);
      ctx.drawImage(imgEl, -imgEl.naturalWidth / 2, -imgEl.naturalHeight / 2);
      ctx.restore();

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error('Could not export cropped image.'));
          },
          'image/jpeg',
          0.92
        );
      });

      const baseName = fileName.replace(/\.[^.]+$/, '') || 'philo_photo';
      const croppedFile = new File([blob], `${baseName}_cropped.jpg`, {
        type: 'image/jpeg',
      });
      const previewUrl = URL.createObjectURL(blob);
      onApply(croppedFile, previewUrl);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not crop this image. Try selecting a photo directly from your device.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const dims = effectiveDimensions();
  const displayW = imgEl ? imgEl.naturalWidth * baseCoverScale * zoom : 0;
  const displayH = imgEl ? imgEl.naturalHeight * baseCoverScale * zoom : 0;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-sm p-0 sm:p-4"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#181210] text-white w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-2xl border border-white/10 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-5 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Crop size={18} className="text-[#E2B6A3]" />
            <div>
              <h4 className="text-sm font-heading uppercase tracking-wider text-white">
                Crop & Adjust Photo
              </h4>
              <p className="text-[11px] text-white/60">
                Drag photo to position • Zoom & choose frame ratio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close cropper"
          >
            <X size={20} />
          </button>
        </div>

        {/* Crop Canvas Area */}
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative flex-1 min-h-[280px] sm:min-h-[360px] bg-[#0B0908] overflow-hidden flex items-center justify-center select-none touch-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {loadError ? (
            <div className="max-w-sm text-center px-6 text-xs text-red-300 space-y-2">
              <p>{loadError}</p>
            </div>
          ) : !imgEl ? (
            <div className="flex flex-col items-center gap-2 text-xs text-white/60">
              <Loader2 size={24} className="animate-spin text-[#E2B6A3]" />
              <span>Loading image...</span>
            </div>
          ) : (
            <>
              {/* Crop Frame Viewport */}
              <div
                style={{
                  width: `${cropBox.w}px`,
                  height: `${cropBox.h}px`,
                }}
                className="relative overflow-hidden border-2 border-[#E2B6A3] shadow-[0_0_0_9999px_rgba(0,0,0,0.68)]"
              >
                <img
                  src={imageSrc}
                  alt="Crop preview"
                  draggable={false}
                  style={{
                    width: `${displayW}px`,
                    height: `${displayH}px`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg)`,
                  }}
                  className="absolute top-1/2 left-1/2 pointer-events-none select-none"
                />

                {/* Rule of Thirds Grid Overlay */}
                <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div key={idx} className="border border-white/20" />
                  ))}
                </div>
              </div>

              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/65 text-white/80 text-[10px] px-3 py-1 rounded-full flex items-center gap-1.5 pointer-events-none">
                <Move size={11} />
                <span>Drag to reposition ({dims.w} × {dims.h})</span>
              </div>
            </>
          )}
        </div>

        {/* Controls Footer */}
        <div className="p-4 sm:p-5 bg-[#1F1715] border-t border-white/10 space-y-4 shrink-0">
          {/* Aspect Ratio Presets */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {ASPECT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setAspectId(preset.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer ${
                  aspectId === preset.id
                    ? 'bg-[#83453B] text-white'
                    : 'bg-white/10 text-white/75 hover:bg-white/20'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Zoom + Rotate Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut size={15} />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                className="flex-1 accent-[#E2B6A3] cursor-pointer"
                aria-label="Zoom"
              />
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn size={15} />
              </button>
              <span className="text-[11px] font-mono text-white/70 w-10 text-right">
                {Math.round(zoom * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white cursor-pointer"
              >
                <RotateCw size={14} />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                  setOffset({ x: 0, y: 0 });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white/80 cursor-pointer"
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!imgEl || isExporting || Boolean(loadError)}
              onClick={handleApplyCrop}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#83453B] hover:bg-[#9c5347] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>Apply Crop</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
