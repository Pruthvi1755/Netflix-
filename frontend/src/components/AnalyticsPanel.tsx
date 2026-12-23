import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Cpu,
  Gauge,
  Radio,
  ShieldAlert,
  Wifi,
  X,
} from 'lucide-react';
import { LiveStreamStats, StreamPreset } from '../types';
import { formatBytes, formatMb, formatRate } from '../lib/presets';

interface AnalyticsPanelProps {
  stats: LiveStreamStats;
  preset: StreamPreset;
  onClose?: () => void;
  compact?: boolean;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({
  stats,
  preset,
  onClose,
  compact = false,
}) => {
  const budgetAlert =
    stats.budgetPercent !== null && stats.budgetPercent >= 80
      ? stats.budgetPercent >= 95
        ? 'critical'
        : 'warning'
      : null;

  const badgeClass =
    stats.adaptiveState === 'optimal'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
      : stats.adaptiveState === 'throttled'
      ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
      : stats.adaptiveState === 'recovering'
      ? 'bg-sky-500/15 text-sky-300 border-sky-400/30'
      : 'bg-zinc-500/15 text-zinc-300 border-zinc-400/20';

  const resolutionLabel =
    stats.measuredWidth && stats.measuredHeight
      ? `${stats.measuredWidth}×${stats.measuredHeight}`
      : '—';

  return (
    <div
      className={`glass-strong rounded-2xl text-zinc-100 font-mono text-[11px] shadow-2xl border border-white/10 ${
        compact ? 'p-3 w-[310px]' : 'p-4 w-full'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/[0.08]">
        <div className="flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-[#f25670]" />
          <span className="font-display font-semibold text-xs tracking-wide text-white uppercase">
            Live Telemetry
          </span>
          <span className={`px-1.5 py-0.5 rounded-md border text-[9px] uppercase ${badgeClass}`}>
            {stats.active ? stats.adaptiveState : 'standby'}
          </span>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-0.5 rounded"
            aria-label="Close telemetry"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Data source honesty indicator */}
      <div className="flex items-center justify-between text-[10px] mb-2.5 text-zinc-400">
        <span className="flex items-center gap-1">
          <Radio className="w-3 h-3 text-emerald-400" />
          {stats.source === 'webrtc_p2p'
            ? 'WebRTC getStats()'
            : stats.source === 'livekit_sfu'
            ? 'LiveKit SFU getStats()'
            : 'No active WebRTC peer'}
        </span>
        <span className="text-zinc-500">{stats.connectionState}</span>
      </div>

      {/* Budget Alert */}
      {budgetAlert && (
        <div
          className={`flex items-start gap-2 p-2 rounded-lg mb-2.5 border text-[10px] ${
            budgetAlert === 'critical'
              ? 'bg-red-500/15 border-red-400/40 text-red-200'
              : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
          }`}
        >
          {budgetAlert === 'critical' ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          )}
          <span>
            Session data budget at{' '}
            <strong>{stats.budgetPercent?.toFixed(0)}%</strong>. Consider switching to Data Saver (480p).
          </span>
        </div>
      )}

      {/* MEASURED Section */}
      <div className="mb-3">
        <div className="flex items-center gap-1.5 text-[9px] font-bold tracking-[0.16em] text-emerald-300 uppercase mb-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          Measured (WebRTC getStats)
        </div>
        <div className="grid grid-cols-2 gap-1.5 tabular-nums">
          <MetricTile label="Resolution" value={resolutionLabel} />
          <MetricTile
            label="Actual FPS"
            value={stats.measuredFps !== null ? `${stats.measuredFps.toFixed(1)} fps` : '—'}
          />
          <MetricTile
            label="Current Bitrate"
            value={formatRate(stats.currentBitrateKbps)}
            highlight
          />
          <MetricTile
            label="RTT Latency"
            value={stats.rttMs !== null ? `${stats.rttMs} ms` : '—'}
          />
          <MetricTile
            label="Upload"
            icon={<ArrowUp className="w-2.5 h-2.5 text-sky-400" />}
            value={formatRate(stats.uploadKbps)}
          />
          <MetricTile
            label="Download"
            icon={<ArrowDown className="w-2.5 h-2.5 text-emerald-400" />}
            value={formatRate(stats.downloadKbps)}
          />
          <MetricTile
            label="Packet Loss"
            value={stats.packetLossPct !== null ? `${stats.packetLossPct.toFixed(2)}%` : '—'}
          />
          <MetricTile
            label="Dropped Frames"
            value={stats.droppedFrames !== null ? String(stats.droppedFrames) : '—'}
          />
          <MetricTile label="Sent Total" value={formatBytes(stats.totalBytesSent)} />
          <MetricTile label="Recv Total" value={formatBytes(stats.totalBytesReceived)} />
        </div>

        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <div className="bg-white/[0.04] rounded-lg px-2 py-1.5 border border-white/[0.05]">
            <div className="text-[9px] text-zinc-500 flex items-center gap-1">
              <Cpu className="w-2.5 h-2.5" /> Video Codec
            </div>
            <div className="text-zinc-200 truncate">{stats.videoCodec || '—'}</div>
          </div>
          <div className="bg-white/[0.04] rounded-lg px-2 py-1.5 border border-white/[0.05]">
            <div className="text-[9px] text-zinc-500 flex items-center gap-1">
              <Wifi className="w-2.5 h-2.5" /> Audio Codec
            </div>
            <div className="text-zinc-200 truncate">{stats.audioCodec || '—'}</div>
          </div>
        </div>
        {stats.iceCandidatePair && (
          <div className="mt-1.5 text-[10px] text-zinc-400 truncate px-1">
            ICE: <span className="text-zinc-200">{stats.iceCandidatePair}</span>
          </div>
        )}
      </div>

      {/* ESTIMATED Section */}
      <div className="pt-2.5 border-t border-white/[0.08]">
        <div className="flex items-center justify-between text-[9px] font-bold tracking-[0.16em] text-[#ecc581] uppercase mb-1.5">
          <span className="flex items-center gap-1.5">
            <Gauge className="w-3 h-3" />
            Estimated Usage
          </span>
          <span className="text-zinc-400 font-normal normal-case tracking-normal">
            {stats.estimatedMbPerHourSource === 'measured_rate'
              ? 'from live rate'
              : `from ${preset.name} target`}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 tabular-nums">
          <MetricTile
            label="Est. / Hour"
            value={formatMb(stats.estimatedMbPerHour)}
            amber
          />
          <MetricTile
            label="Est. Remaining"
            value={formatMb(stats.estimatedRemainingMb)}
            amber
          />
        </div>

        {stats.budgetLimitMb !== null && (
          <div className="mt-2.5">
            <div className="flex justify-between text-[10px] mb-1">
              <span className="text-zinc-400">Session Data Budget</span>
              <span className="text-zinc-200 tabular-nums">
                {formatMb(stats.budgetUsedMb)} / {formatMb(stats.budgetLimitMb)}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  (stats.budgetPercent || 0) >= 90
                    ? 'bg-red-500'
                    : (stats.budgetPercent || 0) >= 75
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, stats.budgetPercent || 0)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <p className="mt-2.5 text-[9.5px] leading-relaxed text-zinc-500">{stats.note}</p>
    </div>
  );
};

const MetricTile: React.FC<{
  label: string;
  value: string;
  icon?: React.ReactNode;
  highlight?: boolean;
  amber?: boolean;
}> = ({ label, value, icon, highlight, amber }) => (
  <div className="bg-white/[0.04] rounded-lg px-2 py-1.5 border border-white/[0.05]">
    <div className="text-[9px] text-zinc-500 flex items-center gap-1">{icon}{label}</div>
    <div
      className={`text-xs font-semibold truncate ${
        highlight ? 'text-[#ff8aa0]' : amber ? 'text-[#ecc581]' : 'text-zinc-100'
      }`}
    >
      {value}
    </div>
  </div>
);
