import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Captions,
  FastForward,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Rewind,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LiveStreamStats, StreamPreset, SubtitleTrack } from '../types';
import { formatDuration } from '../lib/presets';
import { AnalyticsPanel } from './AnalyticsPanel';

interface CustomPlayerProps {
  src?: string;
  mediaStream?: MediaStream | null;
  poster?: string;
  title: string;
  subtitle?: string;
  subtitles?: SubtitleTrack[];
  initialPosition?: number;
  isLiveStream?: boolean;
  canControl?: boolean;
  stats?: LiveStreamStats;
  preset?: StreamPreset;
  videoRefExternal?: React.MutableRefObject<HTMLVideoElement | null>;
  onClose?: () => void;
  onSyncPlay?: (position: number) => void;
  onSyncPause?: (position: number) => void;
  onSyncSeek?: (position: number) => void;
  onSyncRate?: (rate: number) => void;
  onProgress?: (position: number, duration: number, delta: number) => void;
  onDurationChange?: (duration: number) => void;
  onTimeUpdateExternal?: (current: number, duration: number) => void;
  theaterClass?: string;
}

export const CustomPlayer: React.FC<CustomPlayerProps> = ({
  src,
  mediaStream,
  poster,
  title,
  subtitle,
  subtitles = [],
  initialPosition = 0,
  isLiveStream = false,
  canControl = true,
  stats,
  preset,
  videoRefExternal,
  onClose,
  onSyncPlay,
  onSyncPause,
  onSyncSeek,
  onSyncRate,
  onProgress,
  onDurationChange,
  onTimeUpdateExternal,
  theaterClass = 'h-full w-full',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoRef = videoRefExternal || internalVideoRef;
  const hideTimer = useRef<number | null>(null);
  const lastSavedRef = useRef<number>(0);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [activeSub, setActiveSub] = useState<string | null>(
    subtitles.find((s) => s.is_default)?.id || null
  );
  const [showSubMenu, setShowSubMenu] = useState(false);
  const [showRateMenu, setShowRateMenu] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Attach live MediaStream when streaming WebRTC / screen share
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (mediaStream) {
      setErrorMsg(null);
      v.srcObject = mediaStream;
      v.play().catch(() => {
        // Autoplay fallback: mute once if browser blocks unmuted autoplay
        v.muted = true;
        setMuted(true);
        v.play().catch(() => {});
      });
    } else if (v.srcObject) {
      v.srcObject = null;
    }
  }, [mediaStream, videoRef]);

  // Apply initial position once metadata loads
  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    setErrorMsg(null);
    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    setDuration(dur);
    onDurationChange?.(dur);
    if (!isLiveStream && initialPosition > 3 && initialPosition < dur - 5) {
      v.currentTime = initialPosition;
    }
  };

  // Sync native text track visibility
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const tracks = v.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      tracks[i].mode =
        activeSub && subtitles[i]?.id === activeSub ? 'showing' : 'disabled';
    }
  }, [activeSub, subtitles, videoRef]);

  const scheduleHideControls = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (playing && !showSubMenu && !showRateMenu) {
        setShowControls(false);
      }
    }, 2800);
  }, [playing, showRateMenu, showSubMenu]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !canControl) return;
    if (v.paused) {
      v.play().catch(() => {});
      onSyncPlay?.(v.currentTime);
    } else {
      v.pause();
      onSyncPause?.(v.currentTime);
    }
  }, [canControl, onSyncPause, onSyncPlay, videoRef]);

  const seekTo = useCallback(
    (time: number) => {
      const v = videoRef.current;
      if (!v || isLiveStream || !canControl) return;
      const clamped = Math.max(0, Math.min(duration || 0, time));
      v.currentTime = clamped;
      setCurrentTime(clamped);
      onSyncSeek?.(clamped);
    },
    [canControl, duration, isLiveStream, onSyncSeek, videoRef]
  );

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  }, []);

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture().catch(() => {});
    } else {
      await v.requestPictureInPicture().catch(() => {});
    }
  };

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  }, [videoRef]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      } else if (e.key === 'a' || e.key === 'A') {
        if (stats && preset) setShowAnalytics((v) => !v);
      } else if (e.key === 'ArrowRight') {
        seekTo(currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        seekTo(currentTime - 10);
      } else if (e.key === 'Escape' && onClose && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentTime, onClose, preset, seekTo, stats, toggleFullscreen, toggleMute, togglePlay]);

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    setCurrentTime(v.currentTime);
    onTimeUpdateExternal?.(v.currentTime, Number.isFinite(v.duration) ? v.duration : 0);
    if (v.buffered.length > 0) {
      setBufferedEnd(v.buffered.end(v.buffered.length - 1));
    }
    if (!isLiveStream && onProgress && v.duration > 0) {
      const delta = Math.abs(v.currentTime - lastSavedRef.current);
      if (delta >= 10) {
        lastSavedRef.current = v.currentTime;
        onProgress(v.currentTime, v.duration, Math.min(delta, 30));
      }
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHideControls}
      onMouseLeave={() => playing && setShowControls(false)}
      className={`relative bg-black overflow-hidden select-none group ${theaterClass}`}
    >
      <video
        ref={videoRef}
        src={mediaStream ? undefined : src}
        poster={poster}
        playsInline
        crossOrigin="anonymous"
        className="w-full h-full object-contain bg-black"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => {
          if (!mediaStream && src) {
            setErrorMsg(
              'Unable to load this media source. Verify the URL is accessible, non-DRM, and CORS-compatible, or select a local file.'
            );
          }
        }}
      >
        {!mediaStream &&
          subtitles.map((track) => (
            <track
              key={track.id}
              kind="subtitles"
              label={track.label}
              srcLang={track.language}
              src={track.url}
              default={track.is_default}
            />
          ))}
      </video>

      {/* Subtle cinema vignette */}
      <div className="vignette-overlay absolute inset-0" />

      {/* Live badge */}
      {isLiveStream && (
        <div className="absolute top-4 left-4 z-20 flex items-center gap-2 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-[#e53955]/50 text-xs font-mono text-white">
          <span className="w-2 h-2 rounded-full bg-[#e53955] animate-pulse" />
          LIVE WEBRTC STREAM
        </div>
      )}

      {/* Analytics overlay */}
      {showAnalytics && stats && preset && (
        <div className="absolute top-16 right-4 z-30">
          <AnalyticsPanel
            stats={stats}
            preset={preset}
            compact
            onClose={() => setShowAnalytics(false)}
          />
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 p-6">
          <div className="max-w-md glass-strong rounded-2xl p-6 text-center">
            <RotateCcw className="w-8 h-8 text-[#e53955] mx-auto mb-3" />
            <h3 className="font-display font-bold text-lg text-white mb-1.5">
              Playback Interrupted
            </h3>
            <p className="text-sm text-zinc-300 mb-4">{errorMsg}</p>
            <button
              onClick={() => {
                setErrorMsg(null);
                videoRef.current?.load();
              }}
              className="px-4 py-2 rounded-full bg-[#e53955] text-white text-sm font-semibold hover:bg-[#f25670]"
            >
              Retry Source
            </button>
          </div>
        </div>
      )}

      {/* Top Overlay Bar */}
      <div
        className={`absolute top-0 inset-x-0 z-20 p-4 sm:p-5 bg-gradient-to-b from-black/85 via-black/40 to-transparent flex items-center justify-between transition-opacity duration-300 ${
          showControls || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="min-w-0 pr-4">
          <h3 className="font-display font-bold text-base sm:text-lg text-white truncate">
            {title}
          </h3>
          {subtitle && <p className="text-xs text-zinc-300 truncate">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {stats && preset && (
            <button
              onClick={() => setShowAnalytics((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono border transition ${
                showAnalytics
                  ? 'bg-[#e53955] border-[#e53955] text-white'
                  : 'bg-black/55 border-white/15 text-zinc-200 hover:bg-white/15'
              }`}
              title="Toggle live telemetry (A)"
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Stats</span>
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="p-2 rounded-full bg-black/55 hover:bg-white/20 text-white border border-white/15 transition"
              title="Close player (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div
        className={`absolute bottom-0 inset-x-0 z-20 px-4 sm:px-6 pb-4 pt-12 bg-gradient-to-t from-black/95 via-black/60 to-transparent transition-opacity duration-300 ${
          showControls || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Timeline */}
        {!isLiveStream && (
          <div className="mb-3 group/bar">
            <div className="relative h-4 flex items-center">
              <div className="absolute inset-x-0 h-1 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-white/35"
                  style={{
                    width: duration > 0 ? `${(bufferedEnd / duration) * 100}%` : '0%',
                  }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 100}
                step={0.1}
                value={currentTime}
                disabled={!canControl}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="cinema-range relative z-10 w-full"
                aria-label="Seek timeline"
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          {/* Left Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={togglePlay}
              disabled={!canControl}
              className="p-2 rounded-full bg-white text-[#06060a] hover:bg-zinc-200 transition disabled:opacity-50"
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            {!isLiveStream && (
              <>
                <button
                  onClick={() => seekTo(currentTime - 10)}
                  disabled={!canControl}
                  className="p-1.5 rounded-full text-zinc-200 hover:bg-white/15 transition disabled:opacity-40"
                  title="Back 10s"
                >
                  <Rewind className="w-4 h-4" />
                </button>
                <button
                  onClick={() => seekTo(currentTime + 10)}
                  disabled={!canControl}
                  className="p-1.5 rounded-full text-zinc-200 hover:bg-white/15 transition disabled:opacity-40"
                  title="Forward 10s"
                >
                  <FastForward className="w-4 h-4" />
                </button>
              </>
            )}

            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleMute}
                className="p-1.5 rounded-full text-zinc-200 hover:bg-white/15 transition"
                aria-label="Mute"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  const v = videoRef.current;
                  if (v) {
                    v.volume = val;
                    v.muted = val === 0;
                    setMuted(val === 0);
                  }
                }}
                className="cinema-range hidden sm:block w-20"
                aria-label="Volume"
              />
            </div>

            {/* Time */}
            {!isLiveStream ? (
              <span className="text-xs font-mono text-zinc-300 tabular-nums ml-1">
                {formatDuration(currentTime)}{' '}
                <span className="text-zinc-500">/ {formatDuration(duration)}</span>
              </span>
            ) : (
              <span className="text-xs font-mono text-[#ff8aa0]">Synced Live</span>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 relative">
            {!canControl && (
              <span className="hidden md:inline text-[11px] font-mono text-amber-300/90 px-2">
                Host Controls
              </span>
            )}

            {/* Speed */}
            {!isLiveStream && (
              <div className="relative">
                <button
                  onClick={() => {
                    setShowRateMenu((v) => !v);
                    setShowSubMenu(false);
                  }}
                  className="px-2 py-1 rounded-lg text-xs font-mono text-zinc-200 hover:bg-white/15 transition"
                >
                  {rate}×
                </button>
                {showRateMenu && (
                  <div className="absolute bottom-10 right-0 glass-strong rounded-xl p-1.5 min-w-[90px] border border-white/10">
                    {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                      <button
                        key={r}
                        onClick={() => {
                          setRate(r);
                          if (videoRef.current) videoRef.current.playbackRate = r;
                          onSyncRate?.(r);
                          setShowRateMenu(false);
                        }}
                        className={`block w-full text-left px-2.5 py-1 rounded-lg text-xs font-mono ${
                          rate === r
                            ? 'bg-[#e53955] text-white'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {r}×
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Subtitles */}
            {!mediaStream && (
              <div className="relative">
                <button
                  onClick={() => {
                    setShowSubMenu((v) => !v);
                    setShowRateMenu(false);
                  }}
                  className={`p-1.5 rounded-lg transition ${
                    activeSub
                      ? 'text-[#ecc581] bg-white/10'
                      : 'text-zinc-300 hover:bg-white/15'
                  }`}
                  title="Subtitles"
                >
                  <Captions className="w-4 h-4" />
                </button>
                {showSubMenu && (
                  <div className="absolute bottom-10 right-0 glass-strong rounded-xl p-1.5 min-w-[160px] border border-white/10">
                    <button
                      onClick={() => {
                        setActiveSub(null);
                        setShowSubMenu(false);
                      }}
                      className={`block w-full text-left px-2.5 py-1.5 rounded-lg text-xs ${
                        activeSub === null
                          ? 'bg-[#e53955] text-white'
                          : 'text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      Off
                    </button>
                    {subtitles.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setActiveSub(t.id);
                          setShowSubMenu(false);
                        }}
                        className={`block w-full text-left px-2.5 py-1.5 rounded-lg text-xs truncate ${
                          activeSub === t.id
                            ? 'bg-[#e53955] text-white'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                    {subtitles.length === 0 && (
                      <div className="px-2.5 py-1.5 text-[11px] text-zinc-500">
                        No subtitle tracks
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              onClick={togglePiP}
              className="hidden sm:block p-1.5 rounded-lg text-zinc-200 hover:bg-white/15 transition"
              title="Picture in Picture"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            <button
              onClick={toggleFullscreen}
              className="p-1.5 rounded-lg text-zinc-200 hover:bg-white/15 transition"
              title="Fullscreen Theatre Mode (F)"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
