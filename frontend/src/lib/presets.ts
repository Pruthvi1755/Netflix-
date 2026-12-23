import { StreamPreset } from '../types';

export const FALLBACK_PRESETS: StreamPreset[] = [
  {
    id: 'data_saver',
    name: 'Data Saver',
    height: 480,
    width: 854,
    video_bitrate_kbps: 436,
    audio_bitrate_kbps: 64,
    total_bitrate_mbps: 0.5,
    target_fps: 24,
    max_fps: 30,
    estimated_mb_per_hour: 225,
    estimated_label: '225 MB/hr',
    description: 'Mobile hotspots & tight data budgets',
  },
  {
    id: 'balanced',
    name: 'Balanced',
    height: 720,
    width: 1280,
    video_bitrate_kbps: 704,
    audio_bitrate_kbps: 96,
    total_bitrate_mbps: 0.8,
    target_fps: 24,
    max_fps: 30,
    estimated_mb_per_hour: 360,
    estimated_label: '360 MB/hr',
    description: 'Sharp 720p tuned for M1 efficiency',
  },
  {
    id: 'cinema_eco',
    name: 'Cinema Eco',
    height: 1080,
    width: 1920,
    video_bitrate_kbps: 1104,
    audio_bitrate_kbps: 96,
    total_bitrate_mbps: 1.2,
    target_fps: 24,
    max_fps: 30,
    estimated_mb_per_hour: 540,
    estimated_label: '540 MB/hr',
    description: 'Full HD cinema with AV1/VP9 efficiency',
  },
  {
    id: 'cinema_hd',
    name: 'Cinema HD',
    height: 1080,
    width: 1920,
    video_bitrate_kbps: 2372,
    audio_bitrate_kbps: 128,
    total_bitrate_mbps: 2.5,
    target_fps: 24,
    max_fps: 30,
    estimated_mb_per_hour: 1152,
    estimated_label: '1.13 GB/hr',
    description: 'Rich film grain & smooth motion',
  },
  {
    id: 'cinema_ultra',
    name: 'Cinema Ultra',
    height: 1080,
    width: 1920,
    video_bitrate_kbps: 4840,
    audio_bitrate_kbps: 160,
    total_bitrate_mbps: 5.0,
    target_fps: 30,
    max_fps: 30,
    estimated_mb_per_hour: 2304,
    estimated_label: '2.25 GB/hr',
    description: 'High-bitrate reference watch party',
  },
];

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatMb(mb: number | null): string {
  if (mb === null || !Number.isFinite(mb)) return '—';
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function formatRate(kbps: number | null): string {
  if (kbps === null || !Number.isFinite(kbps)) return '—';
  if (kbps >= 1000) return `${(kbps / 1000).toFixed(2)} Mbps`;
  return `${Math.round(kbps)} kbps`;
}

/**
 * Compute or fetch a persistent browser participant identity so reconnects keep host rights.
 */
export function getParticipantId(): string {
  const key = 'afterdark_participant_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `ad_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function getDisplayName(): string {
  return localStorage.getItem('afterdark_display_name') || 'Cinema Guest';
}

export function setDisplayName(name: string): void {
  localStorage.setItem('afterdark_display_name', name.trim() || 'Cinema Guest');
}

export function getOrSetHostId(roomCode: string, hostId?: string): string | null {
  const key = `afterdark_room_host_${roomCode.toUpperCase()}`;
  if (hostId) {
    localStorage.setItem(key, hostId);
    return hostId;
  }
  return localStorage.getItem(key);
}
