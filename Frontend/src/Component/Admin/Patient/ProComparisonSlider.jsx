import React, { useState, useEffect, useRef } from 'react';
import { Camera, RefreshCw, X, Check, RotateCcw, Sparkles, Shield } from 'lucide-react';
import { toast } from 'react-toastify';
import { PHOTO_PRIVACY_OPTIONS } from './dermatologyUtils';

/**
 * Interactive curtain swipe slider for Before / After clinical comparison images.
 */
export const ProComparisonSlider = ({
  beforeSrc,
  afterSrc,
  clinicWatermark = '',
  showWatermark = true,
  photoPrivacy = 'medical_only',
}) => {
  const [sliderPos, setSliderPos] = useState(50);

  return (
    <div className="space-y-3">
      <div className="relative w-full h-[460px] bg-slate-950 rounded-xl overflow-hidden select-none border border-slate-800 shadow-lg">
        {/* After Layer (Base Full) */}
        <img
          src={afterSrc}
          alt="After treatment"
          className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        />

        {/* Before Layer (Clipped from right using clipPath so scale/position stays pixel-aligned) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
        >
          <img
            src={beforeSrc}
            alt="Before treatment"
            className="w-full h-full object-contain"
          />
        </div>

        {/* Vertical Divider Line & Handle */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.6)] pointer-events-none"
          style={{ left: `${sliderPos}%` }}
        >
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-white text-slate-900 shadow-xl flex items-center justify-center font-black text-xs border-2 border-slate-900">
            ↔
          </div>
        </div>

        {/* Interactive Range Input Covering Canvas */}
        <input
          type="range"
          min="2"
          max="98"
          value={sliderPos}
          onChange={(e) => setSliderPos(Number(e.target.value))}
          aria-label="Before and after comparison slider"
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-20"
        />

        {/* Corner Badges */}
        <span className="absolute top-3 left-3 z-10 px-2.5 py-1 bg-amber-500/95 text-white text-[10px] font-black uppercase tracking-widest rounded-md shadow">
          Before
        </span>
        <span className="absolute top-3 right-3 z-10 px-2.5 py-1 bg-emerald-500/95 text-white text-[10px] font-black uppercase tracking-widest rounded-md shadow">
          After
        </span>

        {/* Privacy + Clinic Watermark Badge */}
        <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900/75 text-white text-[10px] font-bold backdrop-blur-xs">
            <Shield className="w-3 h-3 text-rose-400" />
            {PHOTO_PRIVACY_OPTIONS.find((o) => o.value === photoPrivacy)?.shortLabel || 'Medical File Only'}
          </span>
          {showWatermark && clinicWatermark && (
            <span className="px-3 py-1 rounded-md bg-white/15 backdrop-blur-xs text-white text-[11px] font-bold tracking-wide border border-white/20">
              {clinicWatermark}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
        <span>Drag left or right to compare treatment progress</span>
        <button
          type="button"
          onClick={() => setSliderPos(50)}
          className="text-indigo-600 font-bold hover:underline cursor-pointer"
        >
          Reset 50/50
        </button>
      </div>
    </div>
  );
};

/**
 * Live camera capture modal with optional transparent Ghost Overlay of Before image
 * so dermatologists align angle & face distance consistently across visits.
 */
export const GhostCameraCaptureModal = ({
  isOpen,
  onClose,
  onCaptureFile,
  ghostImageSrc = null,
  title = 'Capture Clinical Photo',
}) => {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facingMode, setFacingMode] = useState('environment');
  const [ghostOpacity, setGhostOpacity] = useState(ghostImageSrc ? 35 : 0);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;

    const startCamera = async () => {
      try {
        setCameraError('');
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera access is unavailable in this browser. Please upload a file instead.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setCameraError('Unable to access camera. Check camera permission or upload an image file.');
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, facingMode]);

  if (!isOpen) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      toast.error('Camera feed not ready yet');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `clinical_capture_${Date.now()}.jpg`, { type: 'image/jpeg' });
        onCaptureFile(file);
        onClose();
      },
      'image/jpeg',
      0.92
    );
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden text-white shadow-2xl">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h4 className="font-bold text-sm flex items-center gap-2">
              <Camera className="w-4 h-4 text-rose-400" /> {title}
            </h4>
            {ghostImageSrc && (
              <p className="text-[11px] text-slate-400">
                Ghost Overlay matches the Before photo silhouette for identical framing
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-slate-800 rounded-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {cameraError ? (
            <div className="h-72 rounded-xl bg-slate-800 flex items-center justify-center p-6 text-center text-xs text-rose-300">
              {cameraError}
            </div>
          ) : (
            <div className="relative h-80 sm:h-96 bg-black rounded-xl overflow-hidden flex items-center justify-center">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-contain" />
              {ghostImageSrc && ghostOpacity > 0 && (
                <img
                  src={ghostImageSrc}
                  alt="Ghost alignment overlay"
                  style={{ opacity: ghostOpacity / 100 }}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />
              )}
              {/* Alignment crosshair */}
              <div className="absolute inset-0 border border-white/15 pointer-events-none flex items-center justify-center">
                <div className="w-40 h-52 border border-dashed border-rose-400/50 rounded-full" />
              </div>
            </div>
          )}

          {ghostImageSrc && !cameraError && (
            <div className="flex items-center gap-3 bg-slate-800 p-3 rounded-xl">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs font-semibold whitespace-nowrap">Ghost Overlay ({ghostOpacity}%)</span>
              <input
                type="range"
                min="0"
                max="75"
                value={ghostOpacity}
                onChange={(e) => setGhostOpacity(Number(e.target.value))}
                className="w-full accent-rose-500"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Flip Camera
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-bold text-slate-300 cursor-pointer">
                Cancel
              </button>
              {!cameraError && (
                <button
                  type="button"
                  onClick={handleCapture}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" /> Capture Photo
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Simple lesion marker annotator modal to circle scars, spots, or treatment areas on preview images.
 */
export const ImageAnnotatorModal = ({ isOpen, imageSrc, onClose, onSaveAnnotatedFile }) => {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [penColor, setPenColor] = useState('#ef4444');
  const baseImageRef = useRef(null);

  const drawBase = () => {
    const canvas = canvasRef.current;
    const img = baseImageRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  };

  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      baseImageRef.current = img;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const maxW = 720;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      drawBase();
    };
    img.src = imageSrc;
  }, [isOpen, imageSrc]);

  if (!isOpen || !imageSrc) return null;

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleStart = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getCoords(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
  };

  const handleMove = (e) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getCoords(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleEnd = () => {
    drawingRef.current = false;
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `annotated_skin_${Date.now()}.png`, { type: 'image/png' });
        onSaveAnnotatedFile(file);
        onClose();
      },
      'image/png',
      0.95
    );
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden text-white">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <h4 className="font-bold text-sm">Mark / Circle Treatment Spots</h4>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-slate-800 rounded-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Marker Color:</span>
              {['#ef4444', '#f59e0b', '#10b981', '#3b82f6'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setPenColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-6 h-6 rounded-full cursor-pointer ${penColor === c ? 'ring-2 ring-white scale-110' : ''}`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={drawBase}
              className="px-3 py-1 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Markings
            </button>
          </div>
          <div className="bg-black rounded-xl overflow-hidden flex justify-center touch-none">
            <canvas
              ref={canvasRef}
              onMouseDown={handleStart}
              onMouseMove={handleMove}
              onMouseUp={handleEnd}
              onMouseLeave={handleEnd}
              onTouchStart={handleStart}
              onTouchMove={handleMove}
              onTouchEnd={handleEnd}
              className="max-w-full max-h-[60vh] cursor-crosshair"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-bold text-slate-300 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" /> Apply Markings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
