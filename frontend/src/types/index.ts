export interface SubtitleTrack {
  id: string;
  movie_id: string;
  label: string;
  language: string;
  url: string;
  is_default: boolean;
}

export interface Movie {
  id: string;
  title: string;
  tagline: string;
  description: string;
  year: number;
  duration_seconds: number;
  genres: string;
  rating: number;
  maturity: string;
  language: string;
  director: string;
  cast: string;
  source_type: 'url' | 'local' | 'uploaded' | string;
  video_url: string;
  poster_url: string;
  backdrop_url: string;
  license_note: string;
  resolution_label: string;
  video_codec: string;
  audio_codec: string;
  file_size_bytes: number;
  is_featured: boolean;
  is_favourite: boolean;
  is_seeded: boolean;
  watch_position_seconds: number;
  completed: boolean;
  last_watched_at: string | null;
  created_at: string;
  subtitles: SubtitleTrack[];
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  created_at: string;
  movie_ids: string[];
}

export interface WatchHistoryEntry {
  id: string;
  movie_id: string;
  movie_title: string;
  poster_url: string;
  position_seconds: number;
  duration_seconds: number;
  watched_seconds: number;
  room_code: string | null;
  watched_at: string;
}

export interface StreamPreset {
  id: string;
  name: string;
  height: number;
  width: number;
  video_bitrate_kbps: number;
  audio_bitrate_kbps: number;
  total_bitrate_mbps: number;
  target_fps: number;
  max_fps: number;
  estimated_mb_per_hour: number;
  estimated_label: string;
  description: string;
}

export interface ClientConfig {
  presets: StreamPreset[];
  ice_servers: RTCIceServer[];
  livekit_configured: boolean;
  livekit_url: string;
  turn_configured: boolean;
  max_upload_mb: number;
  codec_preference: string[];
  audio_codec: string;
  drm_policy: string;
}

export interface HealthInfo {
  status: string;
  app: string;
  environment: string;
  database: string;
  session_store: string;
  livekit_configured: boolean;
  turn_configured: boolean;
  ffmpeg: {
    ffmpeg_available: boolean;
    ffprobe_available: boolean;
    version: string;
    hwaccels: string[];
    preferred_hwaccel: string;
    install_hint: string;
  };
}

export interface Room {
  code: string;
  name: string;
  host_id: string;
  host_name: string;
  movie_id: string | null;
  preset_id: string;
  is_locked: boolean;
  host_only_controls: boolean;
  max_participants: number;
  transport_mode: 'auto' | 'p2p' | 'sfu' | string;
  active_topology?: 'p2p' | 'sfu';
  media_mode: 'idle' | 'url' | 'local' | 'screen' | string;
  is_playing: boolean;
  playback_position: number;
  playback_rate: number;
  participant_count?: number;
  created_at?: string;
}

export interface Participant {
  id: string;
  name: string;
  is_host: boolean;
  is_muted: boolean;
  voice_active: boolean;
  media_sharing: boolean;
  joined_at: number;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  kind: 'chat' | 'system' | string;
  content: string;
  created_at: string;
}

export type CodecChoice = 'auto' | 'av1' | 'vp9' | 'h264';

/**
 * Strictly separates live WebRTC getStats() measurements from calculated estimates.
 * When no active WebRTC PeerConnection exists, numeric measured fields remain null.
 */
export interface LiveStreamStats {
  active: boolean;
  source: 'webrtc_p2p' | 'livekit_sfu' | 'none';
  sampledAt: number;
  connectionState: string;
  iceCandidatePair: string;

  // Measured from RTCPeerConnection.getStats()
  measuredWidth: number | null;
  measuredHeight: number | null;
  measuredFps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  currentBitrateKbps: number | null;
  uploadKbps: number | null;
  downloadKbps: number | null;
  totalBytesSent: number;
  totalBytesReceived: number;
  rttMs: number | null;
  packetLossPct: number | null;
  droppedFrames: number | null;
  framesDecoded: number | null;
  framesEncoded: number | null;
  availableOutgoingKbps: number | null;
  qualityLimitationReason: string | null;

  // Estimated (derived from live measured bitrate OR selected preset when idle)
  estimatedMbPerHour: number | null;
  estimatedMbPerHourSource: 'measured_rate' | 'preset_target' | null;
  estimatedRemainingMb: number | null;
  estimatedRemainingSource: 'measured_rate' | 'preset_target' | null;
  budgetUsedMb: number;
  budgetLimitMb: number | null;
  budgetPercent: number | null;

  // Smart adaptive controller status
  adaptiveState: 'optimal' | 'throttled' | 'recovering' | 'idle';
  effectiveVideoCapKbps: number | null;
  note: string;
}
