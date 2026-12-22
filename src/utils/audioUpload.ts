/**
 * Shared Uploaded Audio Asset type for cascading standalone uploaded audio files
 * cleanly across Input, Transmitter, Channel, Receiver, and Output without losing
 * the original Blob URL or native AudioBuffer.
 */
export interface UploadedAudioAsset {
  id: string;
  fileName: string;
  mimeType: string;
  objectUrl: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate: number;
  channels: number;
  buffer: AudioBuffer;
  previewSamples: Float64Array;
  rawFile: File;
}

export async function decodeUploadedAudioFile(file: File): Promise<UploadedAudioAsset> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const arrayBuf = await file.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    await ctx.close();

    // Evenly spaced honest preview strictly for modulator waveform visualization (never looped for playback!)
    const ch0 = decoded.getChannelData(0);
    const previewLen = 2048;
    const previewSamples = new Float64Array(previewLen);
    const step = ch0.length / previewLen;
    for (let i = 0; i < previewLen; i++) {
      previewSamples[i] = ch0[Math.min(ch0.length - 1, Math.floor(i * step))] ?? 0;
    }

    return {
      id: `${file.name}-${file.size}-${Date.now()}`,
      fileName: file.name,
      mimeType: file.type || `audio/${file.name.split('.').pop()?.toLowerCase() || 'wav'}`,
      objectUrl,
      sizeBytes: file.size,
      durationSec: decoded.duration,
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
      buffer: decoded,
      previewSamples,
      rawFile: file,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}
