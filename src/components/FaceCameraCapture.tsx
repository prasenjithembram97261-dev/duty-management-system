"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, RefreshCw, ShieldAlert, VideoOff } from "lucide-react";
import { extractFaceDescriptorFromVideo } from "@/lib/face-recognition";

interface FaceCameraCaptureProps {
  onCaptured: (result: {
    descriptor: number[];
    snapshotDataUrl: string;
    qualityScore: number;
  }) => void;
  capturedPreview?: string | null;
  onReset?: () => void;
  actionLabel?: string;
  autoStart?: boolean;
}

export function FaceCameraCapture({
  onCaptured,
  capturedPreview,
  onReset,
  actionLabel = "Capture Face",
  autoStart = false,
}: FaceCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    setStarting(true);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError(
          "Camera API is not available in this browser context. Please use HTTPS or an authorized alternative punch method."
        );
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission was denied. Please enable camera access in your device settings or use the alternative punch method."
          : "Unable to access device camera. Check that no other app is using it.";
      setError(msg);
    } finally {
      setStarting(false);
    }
  }, []);

  useEffect(() => {
    if (autoStart && !capturedPreview) {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [autoStart, capturedPreview, startCamera, stopCamera]);

  const handleCapture = () => {
    setError(null);
    if (!videoRef.current) return;
    const res = extractFaceDescriptorFromVideo(videoRef.current);
    if (!res.ok || !res.descriptor) {
      setError(res.error ?? "Failed to capture face.");
      return;
    }
    stopCamera();
    onCaptured({
      descriptor: res.descriptor,
      snapshotDataUrl: res.snapshotDataUrl ?? "",
      qualityScore: res.qualityScore ?? 0.8,
    });
  };

  return (
    <div className="space-y-3">
      <div className="relative mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-2xl border-2 border-slate-200 bg-slate-950 shadow-inner dark:border-slate-700">
        {capturedPreview ? (
          <>
            <img
              src={capturedPreview}
              alt="Captured face preview"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600/90 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur">
              <CheckCircle2 className="h-4 w-4" />
              Face Template Captured
            </div>
          </>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full scale-x-[-1] object-cover ${cameraActive ? "block" : "hidden"}`}
            />
            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-52 w-40 rounded-full border-2 border-dashed border-emerald-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
              </div>
            )}
            {!cameraActive && (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-slate-400">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800/80 text-indigo-400">
                  {error ? <VideoOff className="h-7 w-7 text-rose-400" /> : <Camera className="h-7 w-7" />}
                </div>
                <p className="text-xs leading-relaxed">
                  {starting
                    ? "Starting front camera..."
                    : "Tap 'Open Camera' and center your face inside the oval frame."}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-2">
        {capturedPreview ? (
          <button
            type="button"
            onClick={() => {
              onReset?.();
              void startCamera();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className="h-4 w-4" />
            Retake Photo
          </button>
        ) : !cameraActive ? (
          <button
            type="button"
            disabled={starting}
            onClick={() => void startCamera()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <Camera className="h-4 w-4" />
            {starting ? "Opening Camera..." : "Open Camera"}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCapture}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-500/25 transition hover:bg-emerald-500"
          >
            <Camera className="h-4 w-4" />
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
