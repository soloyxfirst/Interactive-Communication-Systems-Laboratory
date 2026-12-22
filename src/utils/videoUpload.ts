export const MAX_VIDEO_DURATION_SEC = 30;

export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.m4v', '.ogg', '.ogv'];

export interface VideoValidationInput {
  name: string;
  type: string;
  durationSec: number;
}

export interface VideoValidationResult {
  valid: boolean;
  error?: string;
}

export interface UploadedVideoAsset {
  name: string;
  durationSec: number;
  objectUrl: string;
  sizeBytes: number;
  mimeType: string;
  width?: number;
  height?: number;
  rawFile?: File;
}

export function isSupportedVideoFile(name: string, mimeType: string): boolean {
  const lowerName = name.toLowerCase();
  const hasVideoMime = mimeType.toLowerCase().startsWith('video/');
  const hasAllowedExt = ALLOWED_VIDEO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  return hasVideoMime || hasAllowedExt;
}

export function validateVideoFileMeta(input: VideoValidationInput): VideoValidationResult {
  if (!isSupportedVideoFile(input.name, input.type)) {
    return {
      valid: false,
      error: `Unsupported file format for "${input.name}". Please upload an MP4 or WebM video file.`,
    };
  }
  if (!Number.isFinite(input.durationSec) || input.durationSec <= 0) {
    return {
      valid: false,
      error: `Could not read a valid duration for "${input.name}". Please choose another MP4 or WebM video.`,
    };
  }
  if (input.durationSec > MAX_VIDEO_DURATION_SEC) {
    return {
      valid: false,
      error: `Video "${input.name}" is ${input.durationSec.toFixed(1)}s long, which exceeds the ${MAX_VIDEO_DURATION_SEC}-second maximum duration.`,
    };
  }
  return { valid: true };
}

export function formatVideoDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.0s';
  return `${seconds.toFixed(1)}s`;
}

export function probeVideoDurationAndWaveform(
  file: File,
  sampleCount: number
): Promise<{ durationSec: number; objectUrl: string; waveformSamples: Float64Array }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const cleanupVideo = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.onseeked = null;
    };

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanupVideo();
      URL.revokeObjectURL(objectUrl);
      reject(new Error(message));
    };

    const timer = window.setTimeout(() => {
      fail(`Timed out while reading metadata from "${file.name}".`);
    }, 8000);

    video.onerror = () => {
      window.clearTimeout(timer);
      fail(`Unable to decode "${file.name}". Please select a valid MP4 or WebM video.`);
    };

    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const durationSec = video.duration;
      const validation = validateVideoFileMeta({
        name: file.name,
        type: file.type,
        durationSec,
      });
      if (!validation.valid) {
        fail(validation.error ?? 'Invalid video file.');
        return;
      }

      // Extract luminance scanline samples from a representative video frame (or fallback deterministic scanline)
      const fallbackWaveform = () => {
        const out = new Float64Array(sampleCount);
        const seed = file.name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 17);
        for (let i = 0; i < sampleCount; i++) {
          const t = i / sampleCount;
          out[i] =
            0.55 * Math.sin(2 * Math.PI * (6 + (seed % 7)) * t) +
            0.3 * Math.cos(2 * Math.PI * 19 * t + 0.4) +
            0.15 * Math.sin(2 * Math.PI * 37 * t);
        }
        return out;
      };

      const seekTarget = Math.min(0.25, Math.max(0.02, durationSec * 0.1));
      const seekTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanupVideo();
          resolve({ durationSec, objectUrl, waveformSamples: fallbackWaveform() });
        }
      }, 2000);

      video.onseeked = () => {
        window.clearTimeout(seekTimeout);
        if (settled) return;
        settled = true;
        cleanupVideo();
        try {
          const canvas = document.createElement('canvas');
          const w = 64;
          const h = 32;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ durationSec, objectUrl, waveformSamples: fallbackWaveform() });
            return;
          }
          ctx.drawImage(video, 0, 0, w, h);
          const pixels = ctx.getImageData(0, 0, w, h).data;
          const row = Math.floor(h / 2);
          const rowLuma = new Float64Array(w);
          let mean = 0;
          for (let x = 0; x < w; x++) {
            const idx = (row * w + x) * 4;
            const y = 0.299 * pixels[idx] + 0.587 * pixels[idx + 1] + 0.114 * pixels[idx + 2];
            rowLuma[x] = y / 127.5 - 1;
            mean += rowLuma[x];
          }
          mean /= w;
          const out = new Float64Array(sampleCount);
          for (let i = 0; i < sampleCount; i++) {
            const pos = (i / sampleCount) * (w - 1);
            const i0 = Math.floor(pos);
            const i1 = Math.min(w - 1, i0 + 1);
            const frac = pos - i0;
            out[i] = (rowLuma[i0] * (1 - frac) + rowLuma[i1] * frac) - mean;
          }
          resolve({ durationSec, objectUrl, waveformSamples: out });
        } catch {
          resolve({ durationSec, objectUrl, waveformSamples: fallbackWaveform() });
        }
      };

      try {
        video.currentTime = seekTarget;
      } catch {
        window.clearTimeout(seekTimeout);
        if (!settled) {
          settled = true;
          cleanupVideo();
          resolve({ durationSec, objectUrl, waveformSamples: fallbackWaveform() });
        }
      }
    };

    video.src = objectUrl;
  });
}
