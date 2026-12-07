"use client";

import React, { useState } from "react";
import { RotateCcw, ShieldCheck, X, ZoomIn, ZoomOut } from "lucide-react";

interface SafetyPassModalProps {
  open: boolean;
  onClose: () => void;
  url: string | null;
  employeeName: string;
  spNumber: string;
  mimeType?: string | null;
}

export function SafetyPassModal({
  open,
  onClose,
  url,
  employeeName,
  spNumber,
  mimeType,
}: SafetyPassModalProps) {
  const [zoom, setZoom] = useState(1);

  if (!open) return null;

  const isPdf = mimeType?.includes("pdf") || url?.toLowerCase().includes(".pdf");

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Safety Pass Preview"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 text-white sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold sm:text-base">Safety Pass Document</h3>
            <p className="text-xs text-slate-400">
              {employeeName} &bull; <span className="font-mono">{spNumber}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {!isPdf && url && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="rounded-lg bg-slate-800 p-2 text-slate-200 transition hover:bg-slate-700"
                title="Zoom out"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="min-w-[3.2rem] text-center font-mono text-xs text-slate-300">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="rounded-lg bg-slate-800 p-2 text-slate-200 transition hover:bg-slate-700"
                title="Zoom in"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="rounded-lg bg-slate-800 p-2 text-slate-200 transition hover:bg-slate-700"
                title="Reset zoom"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="ml-1 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-500"
          >
            <X className="h-4 w-4" />
            Close
          </button>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-auto p-4 sm:p-8">
        {!url ? (
          <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-300">
            <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-slate-500" />
            <p className="font-semibold text-white">No Safety Pass Uploaded Yet</p>
            <p className="mt-1.5 text-sm text-slate-400">
              Your administrator has not uploaded your scanned Safety Pass image yet. Once uploaded,
              it will be securely available here.
            </p>
          </div>
        ) : isPdf ? (
          <iframe
            src={url}
            title="Safety Pass PDF"
            className="h-full w-full max-w-4xl rounded-xl border border-slate-800 bg-white"
          />
        ) : (
          <div className="flex items-center justify-center">
            <img
              src={url}
              alt={`Safety Pass for ${employeeName}`}
              style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
              className="max-h-[82vh] max-w-full rounded-xl object-contain shadow-2xl transition-transform duration-150"
            />
          </div>
        )}
      </div>
    </div>
  );
}
