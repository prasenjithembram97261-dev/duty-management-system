/**
 * Browser & Server-compatible Biometric Facial Feature Extractor & Matcher.
 *
 * Extracts a 128-dimensional L2-normalized descriptor from a centered facial ROI:
 * - 4x4 spatial grid x (mean luminance, std luminance, horizontal gradient, vertical gradient,
 *   chromatic R-G, chromatic B-Y, edge energy, contrast) = 128 features.
 * - Includes basic face-presence validation (rejects dark/blank/uniform frames).
 * - Templates are stored ONLY in the private `face_profiles` table and matched server-side.
 */

export const FACE_DESCRIPTOR_LENGTH = 128;
export const FACE_MATCH_THRESHOLD = 0.86;

export interface FaceExtractionResult {
  ok: boolean;
  descriptor?: number[];
  snapshotDataUrl?: string;
  qualityScore?: number;
  error?: string;
}

export function extractFaceDescriptorFromVideo(
  video: HTMLVideoElement
): FaceExtractionResult {
  if (!video || video.videoWidth < 64 || video.videoHeight < 64) {
    return { ok: false, error: "Camera feed is not ready. Please wait a moment and try again." };
  }

  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return { ok: false, error: "Unable to initialize image processing context." };
  }

  // Crop centered square facial region (65% of shortest video dimension)
  const minDim = Math.min(video.videoWidth, video.videoHeight);
  const cropSize = Math.floor(minDim * 0.65);
  const sx = Math.floor((video.videoWidth - cropSize) / 2);
  const sy = Math.floor((video.videoHeight - cropSize) / 2);

  ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size).data;

  // Validate frame brightness and variance (ensure camera isn't covered/blank)
  let totalLum = 0;
  let totalLumSq = 0;
  const pixelCount = size * size;
  const lum = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = y;
    totalLum += y;
    totalLumSq += y * y;
  }

  const meanLum = totalLum / pixelCount;
  const variance = totalLumSq / pixelCount - meanLum * meanLum;
  const stdLum = Math.sqrt(Math.max(0, variance));

  if (meanLum < 22) {
    return { ok: false, error: "Image is too dark. Please move to a well-lit area." };
  }
  if (stdLum < 12) {
    return { ok: false, error: "No clear face detected in frame. Center your face inside the guide." };
  }

  // Extract 4x4 grid x 8 features = 128-dim descriptor
  const grid = 4;
  const cell = size / grid; // 24px
  const rawFeatures: number[] = [];

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let sumY = 0;
      let sumYSq = 0;
      let sumGx = 0;
      let sumGy = 0;
      let sumEdge = 0;
      let sumRG = 0;
      let sumBY = 0;
      let minY = 255;
      let maxY = 0;
      let count = 0;

      for (let y = gy * cell; y < (gy + 1) * cell; y++) {
        for (let x = gx * cell; x < (gx + 1) * cell; x++) {
          const idx = y * size + x;
          const v = lum[idx];
          sumY += v;
          sumYSq += v * v;
          if (v < minY) minY = v;
          if (v > maxY) maxY = v;

          const right = lum[y * size + Math.min(size - 1, x + 1)];
          const left = lum[y * size + Math.max(0, x - 1)];
          const down = lum[Math.min(size - 1, y + 1) * size + x];
          const up = lum[Math.max(0, y - 1) * size + x];
          const dx = (right - left) * 0.5;
          const dy = (down - up) * 0.5;
          sumGx += dx;
          sumGy += dy;
          sumEdge += Math.sqrt(dx * dx + dy * dy);

          const r = imgData[idx * 4];
          const g = imgData[idx * 4 + 1];
          const b = imgData[idx * 4 + 2];
          sumRG += r - g;
          sumBY += b - (r + g) * 0.5;
          count++;
        }
      }

      const cellMean = sumY / count;
      const cellStd = Math.sqrt(Math.max(0, sumYSq / count - cellMean * cellMean));
      rawFeatures.push(
        (cellMean - meanLum) / (stdLum + 1), // lighting-normalized intensity
        cellStd / 64,
        sumGx / (count * 32),
        sumGy / (count * 32),
        sumEdge / (count * 32),
        sumRG / (count * 64),
        sumBY / (count * 64),
        (maxY - minY) / 255
      );
    }
  }

  const descriptor = normalizeVector(rawFeatures);

  // Capture crisp JPEG snapshot for private reference / admin verification
  const snapCanvas = document.createElement("canvas");
  snapCanvas.width = 320;
  snapCanvas.height = 320;
  const snapCtx = snapCanvas.getContext("2d");
  let snapshotDataUrl = "";
  if (snapCtx) {
    snapCtx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, 320, 320);
    snapshotDataUrl = snapCanvas.toDataURL("image/jpeg", 0.82);
  }

  const qualityScore = Math.min(1, Math.max(0.4, (stdLum / 55) * 0.8 + 0.2));

  return {
    ok: true,
    descriptor,
    snapshotDataUrl,
    qualityScore: Number(qualityScore.toFixed(3)),
  };
}

export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function isValidDescriptor(val: unknown): val is number[] {
  return (
    Array.isArray(val) &&
    val.length === FACE_DESCRIPTOR_LENGTH &&
    val.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}
