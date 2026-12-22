import React, { useRef, useState } from 'react';
import { AlertCircle, Film, RefreshCw, Trash2, Upload } from 'lucide-react';
import {
  MAX_VIDEO_DURATION_SEC,
  formatVideoDuration,
  probeVideoDurationAndWaveform,
  type UploadedVideoAsset,
} from '../utils/videoUpload';

interface VideoUploadPanelProps {
  uploadedVideo: UploadedVideoAsset | null;
  sampleCount: number;
  onAcceptVideo: (asset: UploadedVideoAsset, waveformSamples: Float64Array) => void;
  onRemoveVideo: () => void;
}

export const VideoUploadPanel: React.FC<VideoUploadPanelProps> = ({
  uploadedVideo,
  sampleCount,
  onAcceptVideo,
  onRemoveVideo,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file triggers onChange
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setIsProcessing(true);
    try {
      const { durationSec, objectUrl, waveformSamples } = await probeVideoDurationAndWaveform(
        file,
        sampleCount
      );
      onAcceptVideo(
        {
          name: file.name,
          durationSec,
          objectUrl,
          sizeBytes: file.size,
          mimeType: file.type || 'video/mp4',
          rawFile: file,
        },
        waveformSamples
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to process video file. Please upload an MP4 or WebM file under 30 seconds.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      data-testid="video-upload-panel"
      className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 flex flex-col gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458]">
          <Film className="w-3.5 h-3.5 text-[#1d5bbf]" />
          <span>Video Input (Max {MAX_VIDEO_DURATION_SEC}s)</span>
        </div>
        <span className="text-[11px] font-mono text-slate-500">MP4 / WebM</span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/*,.mp4,.webm"
        aria-label="Upload video file (maximum 30 seconds)"
        onChange={handleFileChange}
        className="sr-only"
      />

      {!uploadedVideo ? (
        <button
          type="button"
          disabled={isProcessing}
          onClick={() => fileInputRef.current?.click()}
          className="w-full px-3 py-2.5 rounded-lg border border-dashed border-[#1d5bbf]/60 bg-white hover:bg-[#eef5ff] text-xs font-semibold text-[#163458] flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          <Upload className="w-3.5 h-3.5 text-[#1d5bbf]" />
          <span>{isProcessing ? 'Validating video duration...' : 'Choose Video File (≤ 30s)'}</span>
        </button>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs flex flex-col gap-0.5">
            <div className="font-semibold text-[#13253b] truncate" title={uploadedVideo.name}>
              {uploadedVideo.name}
            </div>
            <div className="text-[11px] font-mono text-slate-600 tabular-nums">
              Duration: {formatVideoDuration(uploadedVideo.durationSec)} · Max {MAX_VIDEO_DURATION_SEC}s
            </div>
          </div>

          <video
            src={uploadedVideo.objectUrl}
            controls
            muted
            playsInline
            aria-label="Muted video thumbnail preview"
            className="w-full rounded-lg border border-slate-300 bg-black max-h-40 object-contain"
          />
          <p className="text-[10px] text-slate-500">
            Sidebar preview is muted; use the main audio player to hear the embedded audio track.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#163458] flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{isProcessing ? 'Checking...' : 'Replace'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                onRemoveVideo();
              }}
              className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-medium text-rose-800 flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3 h-3" />
              <span>Remove</span>
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs text-rose-900 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
