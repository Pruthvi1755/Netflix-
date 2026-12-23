import { CodecChoice, LiveStreamStats, StreamPreset } from '../types';

/**
 * Reorder codec preferences on an RTCRtpTransceiver using browser capabilities.
 * Prefers AV1 -> VP9 -> H.264 (hardware accelerated on Apple Silicon) with automatic fallback.
 */
export function applyVideoCodecPreferences(
  transceiver: RTCRtpTransceiver,
  choice: CodecChoice = 'auto'
): string[] {
  if (typeof RTCRtpSender === 'undefined' || !RTCRtpSender.getCapabilities) return [];
  const caps = RTCRtpSender.getCapabilities('video');
  if (!caps?.codecs?.length || !('setCodecPreferences' in transceiver)) return [];

  const order =
    choice === 'auto'
      ? ['video/AV1', 'video/VP9', 'video/H264', 'video/VP8']
      : choice === 'av1'
      ? ['video/AV1', 'video/VP9', 'video/H264']
      : choice === 'vp9'
      ? ['video/VP9', 'video/H264', 'video/VP8']
      : ['video/H264', 'video/VP9', 'video/VP8'];

  const prioritized: RTCRtpCodec[] = [];
  for (const mime of order) {
    for (const codec of caps.codecs) {
      if (codec.mimeType.toLowerCase() === mime.toLowerCase()) {
        prioritized.push(codec);
      }
    }
  }
  const rest = caps.codecs.filter(
    (c) => !prioritized.includes(c) && !c.mimeType.toLowerCase().includes('red') && !c.mimeType.toLowerCase().includes('ulpfec')
  );
  const finalList = [...prioritized, ...rest];
  try {
    transceiver.setCodecPreferences(finalList);
  } catch {
    // Some browsers throw if optional codecs aren't fully negotiable; silently fall back.
  }
  return order;
}

/**
 * Prioritize Opus for audio tracks and tune SDP for efficient low-bitrate speech/cinema audio.
 */
export function tuneOpusAndBitrateSdp(sdp: string, audioBitrateKbps: number): string {
  const maxAvg = Math.max(24000, Math.min(256000, Math.round(audioBitrateKbps * 1000)));
  // Find Opus payload type
  const opusMatch = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000\/2/i);
  if (!opusMatch) return sdp;
  const pt = opusMatch[1];
  const fmtpRegex = new RegExp(`a=fmtp:${pt}\\s+([^\\r\\n]+)`, 'i');
  if (fmtpRegex.test(sdp)) {
    return sdp.replace(fmtpRegex, (_m, params: string) => {
      const cleaned = params
        .split(';')
        .map((p) => p.trim())
        .filter((p) => p && !p.startsWith('maxaveragebitrate=') && !p.startsWith('stereo=') && !p.startsWith('useinbandfec='));
      cleaned.push(`maxaveragebitrate=${maxAvg}`, 'stereo=1', 'sprop-stereo=1', 'useinbandfec=1', 'usedtx=1');
      return `a=fmtp:${pt} ${cleaned.join(';')}`;
    });
  }
  return sdp.replace(
    new RegExp(`(a=rtpmap:${pt}\\s+opus/48000/2\\r?\\n)`, 'i'),
    `$1a=fmtp:${pt} minptime=10;useinbandfec=1;usedtx=1;stereo=1;sprop-stereo=1;maxaveragebitrate=${maxAvg}\r\n`
  );
}

/**
 * Apply preset bitrate, framerate (24-30 FPS cinema priority), and resolution scaling caps
 * directly onto an active WebRTC RTCRtpSender.
 */
export async function applyPresetToSender(
  sender: RTCRtpSender,
  preset: StreamPreset,
  kind: 'video' | 'audio',
  videoCapMultiplier = 1.0
): Promise<number | null> {
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    if (kind === 'video') {
      const effectiveKbps = Math.max(
        220,
        Math.round(preset.video_bitrate_kbps * videoCapMultiplier)
      );
      params.encodings[0].maxBitrate = effectiveKbps * 1000;
      params.encodings[0].maxFramerate = preset.target_fps;
      // Preserve cinema resolution preference unless bandwidth collapses severely
      params.degradationPreference =
        videoCapMultiplier < 0.65 ? 'maintain-framerate' : 'maintain-resolution';
      await sender.setParameters(params);
      return effectiveKbps;
    } else {
      params.encodings[0].maxBitrate = preset.audio_bitrate_kbps * 1000;
      await sender.setParameters(params);
      return preset.audio_bitrate_kbps;
    }
  } catch {
    return null;
  }
}

export function getSupportedBrowserCodecs(): {
  av1: boolean;
  vp9: boolean;
  h264: boolean;
  opus: boolean;
} {
  if (typeof RTCRtpSender === 'undefined' || !RTCRtpSender.getCapabilities) {
    return { av1: false, vp9: false, h264: false, opus: false };
  }
  const v = RTCRtpSender.getCapabilities('video')?.codecs || [];
  const a = RTCRtpSender.getCapabilities('audio')?.codecs || [];
  const has = (list: RTCRtpCodec[], mime: string) =>
    list.some((c) => c.mimeType.toLowerCase() === mime.toLowerCase());
  return {
    av1: has(v, 'video/AV1'),
    vp9: has(v, 'video/VP9'),
    h264: has(v, 'video/H264'),
    opus: has(a, 'audio/opus'),
  };
}

interface PreviousSample {
  timestamp: number;
  bytesSent: number;
  bytesReceived: number;
  packetsLost: number;
  packetsTotal: number;
}

/**
 * Sample genuine WebRTC RTCPeerConnection.getStats() telemetry.
 * Never fabricates or hardcodes metrics: unavailable values stay null.
 */
export class WebRTCStatsMonitor {
  private prev: PreviousSample | null = null;

  public reset(): void {
    this.prev = null;
  }

  public async sample(
    pc: RTCPeerConnection,
    preset: StreamPreset,
    remainingDurationSec: number,
    budgetLimitMb: number | null,
    adaptiveState: LiveStreamStats['adaptiveState'],
    effectiveVideoCapKbps: number | null,
    source: 'webrtc_p2p' | 'livekit_sfu' = 'webrtc_p2p'
  ): Promise<LiveStreamStats> {
    const report = await pc.getStats();
    const now = performance.now();

    let totalBytesSent = 0;
    let totalBytesReceived = 0;
    let measuredWidth: number | null = null;
    let measuredHeight: number | null = null;
    let measuredFps: number | null = null;
    let videoCodec: string | null = null;
    let audioCodec: string | null = null;
    let rttMs: number | null = null;
    let packetsLost = 0;
    let packetsTotal = 0;
    let droppedFrames: number | null = null;
    let framesDecoded: number | null = null;
    let framesEncoded: number | null = null;
    let availableOutgoingKbps: number | null = null;
    let qualityLimitationReason: string | null = null;
    let iceCandidatePair = 'Negotiating';

    const codecs = new Map<string, string>();
    report.forEach((stat) => {
      if (stat.type === 'codec') {
        const mime = (stat as { mimeType?: string }).mimeType || '';
        const fmtp = (stat as { sdpFmtpLine?: string }).sdpFmtpLine || '';
        const clean = mime.replace(/^(video|audio)\//i, '').toUpperCase();
        codecs.set(stat.id, fmtp ? `${clean} (${fmtp.slice(0, 18)})` : clean);
      }
    });

    const candidates = new Map<string, { candidateType?: string; protocol?: string }>();
    report.forEach((stat) => {
      if (stat.type === 'local-candidate' || stat.type === 'remote-candidate') {
        candidates.set(stat.id, {
          candidateType: (stat as { candidateType?: string }).candidateType,
          protocol: (stat as { protocol?: string }).protocol,
        });
      }
    });

    report.forEach((stat) => {
      if (stat.type === 'outbound-rtp') {
        const s = stat as RTCOutboundRtpStreamStats & { codecId?: string; qualityLimitationReason?: string };
        totalBytesSent += s.bytesSent || 0;
        if (s.kind === 'video') {
          if (s.frameWidth) measuredWidth = s.frameWidth;
          if (s.frameHeight) measuredHeight = s.frameHeight;
          if (typeof s.framesPerSecond === 'number') measuredFps = s.framesPerSecond;
          if (typeof s.framesEncoded === 'number') framesEncoded = s.framesEncoded;
          if (s.codecId && codecs.has(s.codecId)) videoCodec = codecs.get(s.codecId) || null;
          if (s.qualityLimitationReason) qualityLimitationReason = s.qualityLimitationReason;
        } else if (s.kind === 'audio' && s.codecId && codecs.has(s.codecId)) {
          audioCodec = codecs.get(s.codecId) || null;
        }
      }

      if (stat.type === 'inbound-rtp') {
        const s = stat as RTCInboundRtpStreamStats & { codecId?: string };
        totalBytesReceived += s.bytesReceived || 0;
        packetsLost += s.packetsLost || 0;
        packetsTotal += (s.packetsReceived || 0) + (s.packetsLost || 0);
        if (s.kind === 'video') {
          if (s.frameWidth) measuredWidth = s.frameWidth;
          if (s.frameHeight) measuredHeight = s.frameHeight;
          if (typeof s.framesPerSecond === 'number') measuredFps = s.framesPerSecond;
          if (typeof s.framesDropped === 'number') droppedFrames = s.framesDropped;
          if (typeof s.framesDecoded === 'number') framesDecoded = s.framesDecoded;
          if (s.codecId && codecs.has(s.codecId)) videoCodec = codecs.get(s.codecId) || null;
        } else if (s.kind === 'audio' && s.codecId && codecs.has(s.codecId)) {
          audioCodec = codecs.get(s.codecId) || null;
        }
      }

      if (stat.type === 'candidate-pair') {
        const cp = stat as RTCIceCandidatePairStats & { selected?: boolean };
        if (cp.nominated || cp.state === 'succeeded' || cp.selected) {
          if (typeof cp.currentRoundTripTime === 'number') {
            rttMs = Math.round(cp.currentRoundTripTime * 1000);
          }
          if (typeof cp.availableOutgoingBitrate === 'number') {
            availableOutgoingKbps = Math.round(cp.availableOutgoingBitrate / 1000);
          }
          const local = candidates.get(cp.localCandidateId || '');
          const remote = candidates.get(cp.remoteCandidateId || '');
          if (local || remote) {
            iceCandidatePair = `${local?.candidateType || '?'} ↔ ${remote?.candidateType || '?'} (${(local?.protocol || 'udp').toUpperCase()})`;
          }
        }
      }
    });

    let uploadKbps: number | null = null;
    let downloadKbps: number | null = null;
    let packetLossPct: number | null = null;

    if (this.prev && now > this.prev.timestamp) {
      const dtSec = (now - this.prev.timestamp) / 1000;
      const dSent = Math.max(0, totalBytesSent - this.prev.bytesSent);
      const dRecv = Math.max(0, totalBytesReceived - this.prev.bytesReceived);
      uploadKbps = (dSent * 8) / 1000 / dtSec;
      downloadKbps = (dRecv * 8) / 1000 / dtSec;

      const dLost = Math.max(0, packetsLost - this.prev.packetsLost);
      const dTotal = Math.max(0, packetsTotal - this.prev.packetsTotal);
      if (dTotal > 0) {
        packetLossPct = (dLost / dTotal) * 100;
      } else if (packetsTotal > 0) {
        packetLossPct = 0;
      }
    }

    this.prev = {
      timestamp: now,
      bytesSent: totalBytesSent,
      bytesReceived: totalBytesReceived,
      packetsLost,
      packetsTotal,
    };

    const currentBitrateKbps =
      uploadKbps !== null && downloadKbps !== null
        ? Math.max(uploadKbps, downloadKbps)
        : uploadKbps ?? downloadKbps;

    // Estimate hourly consumption strictly using measured rate when active (> 5 kbps),
    // otherwise transparently mark as preset_target.
    const hasLiveRate = currentBitrateKbps !== null && currentBitrateKbps > 5;
    const rateForEstimateKbps = hasLiveRate
      ? currentBitrateKbps!
      : preset.total_bitrate_mbps * 1000;
    const estimatedMbPerHour = (rateForEstimateKbps * 3600) / 8 / 1024;
    const estimatedRemainingMb =
      remainingDurationSec > 0
        ? (rateForEstimateKbps * remainingDurationSec) / 8 / 1024
        : null;

    const totalBytes = totalBytesSent + totalBytesReceived;
    const budgetUsedMb = totalBytes / (1024 * 1024);
    const budgetPercent =
      budgetLimitMb && budgetLimitMb > 0
        ? Math.min(100, (budgetUsedMb / budgetLimitMb) * 100)
        : null;

    return {
      active: true,
      source,
      sampledAt: Date.now(),
      connectionState: pc.connectionState || pc.iceConnectionState || 'connecting',
      iceCandidatePair,
      measuredWidth,
      measuredHeight,
      measuredFps,
      videoCodec,
      audioCodec,
      currentBitrateKbps,
      uploadKbps,
      downloadKbps,
      totalBytesSent,
      totalBytesReceived,
      rttMs,
      packetLossPct,
      droppedFrames,
      framesDecoded,
      framesEncoded,
      availableOutgoingKbps,
      qualityLimitationReason,
      estimatedMbPerHour,
      estimatedMbPerHourSource: hasLiveRate ? 'measured_rate' : 'preset_target',
      estimatedRemainingMb,
      estimatedRemainingSource:
        estimatedRemainingMb === null ? null : hasLiveRate ? 'measured_rate' : 'preset_target',
      budgetUsedMb,
      budgetLimitMb,
      budgetPercent,
      adaptiveState,
      effectiveVideoCapKbps,
      note: 'Live values sampled directly from RTCPeerConnection.getStats().',
    };
  }
}

export function createIdleStats(
  preset: StreamPreset,
  remainingDurationSec: number,
  budgetLimitMb: number | null
): LiveStreamStats {
  const estPerHour = preset.estimated_mb_per_hour;
  const estRemaining =
    remainingDurationSec > 0
      ? (preset.total_bitrate_mbps * 1000 * remainingDurationSec) / 8 / 1024
      : null;
  return {
    active: false,
    source: 'none',
    sampledAt: Date.now(),
    connectionState: 'idle',
    iceCandidatePair: 'No active WebRTC peer',
    measuredWidth: null,
    measuredHeight: null,
    measuredFps: null,
    videoCodec: null,
    audioCodec: null,
    currentBitrateKbps: null,
    uploadKbps: null,
    downloadKbps: null,
    totalBytesSent: 0,
    totalBytesReceived: 0,
    rttMs: null,
    packetLossPct: null,
    droppedFrames: null,
    framesDecoded: null,
    framesEncoded: null,
    availableOutgoingKbps: null,
    qualityLimitationReason: null,
    estimatedMbPerHour: estPerHour,
    estimatedMbPerHourSource: 'preset_target',
    estimatedRemainingMb: estRemaining,
    estimatedRemainingSource: estRemaining === null ? null : 'preset_target',
    budgetUsedMb: 0,
    budgetLimitMb,
    budgetPercent: budgetLimitMb ? 0 : null,
    adaptiveState: 'idle',
    effectiveVideoCapKbps: null,
    note: 'Start screen share, local P2P stream, or voice chat to collect live getStats() telemetry.',
  };
}
