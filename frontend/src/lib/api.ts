import {
  ClientConfig,
  HealthInfo,
  Movie,
  Playlist,
  Room,
  SubtitleTrack,
  WatchHistoryEntry,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
    } catch {
      // ignore json parse error
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  health: () => request<HealthInfo>('/api/health'),
  config: () => request<ClientConfig>('/api/config'),

  // Movies
  listMovies: (params?: {
    q?: string;
    genre?: string;
    favourite?: boolean;
    continue_watching?: boolean;
    source_type?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.genre && params.genre !== 'All') qs.set('genre', params.genre);
    if (params?.favourite) qs.set('favourite', 'true');
    if (params?.continue_watching) qs.set('continue_watching', 'true');
    if (params?.source_type && params.source_type !== 'all') qs.set('source_type', params.source_type);
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<Movie[]>(`/api/movies${suffix}`);
  },
  getMovie: (id: string) => request<Movie>(`/api/movies/${id}`),
  createMovie: (payload: Partial<Movie>) =>
    request<Movie>('/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateMovie: (id: string, payload: Partial<Movie>) =>
    request<Movie>(`/api/movies/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteMovie: (id: string) => request<void>(`/api/movies/${id}`, { method: 'DELETE' }),
  uploadMovie: (form: FormData) =>
    request<Movie>('/api/movies/upload', { method: 'POST', body: form }),
  uploadPoster: (movieId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<Movie>(`/api/movies/${movieId}/poster`, { method: 'POST', body: form });
  },
  uploadSubtitle: (movieId: string, file: File, label: string, language: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('label', label);
    form.append('language', language);
    form.append('is_default', 'true');
    return request<SubtitleTrack>(`/api/movies/${movieId}/subtitles`, { method: 'POST', body: form });
  },
  updateProgress: (
    movieId: string,
    payload: {
      position_seconds: number;
      duration_seconds: number;
      watched_delta_seconds: number;
      room_code?: string;
    }
  ) =>
    request<Movie>(`/api/movies/${movieId}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // History
  listHistory: () => request<WatchHistoryEntry[]>('/api/history'),

  // Playlists
  listPlaylists: () => request<Playlist[]>('/api/playlists'),
  createPlaylist: (name: string, description = '') =>
    request<Playlist>('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    }),
  deletePlaylist: (id: string) => request<void>(`/api/playlists/${id}`, { method: 'DELETE' }),
  addToPlaylist: (playlistId: string, movieId: string) =>
    request<Playlist>(`/api/playlists/${playlistId}/movies/${movieId}`, { method: 'POST' }),
  removeFromPlaylist: (playlistId: string, movieId: string) =>
    request<Playlist>(`/api/playlists/${playlistId}/movies/${movieId}`, { method: 'DELETE' }),

  // Rooms
  listRooms: () => request<Room[]>('/api/rooms'),
  getRoom: (code: string) => request<Room>(`/api/rooms/${encodeURIComponent(code)}`),
  createRoom: (payload: {
    name: string;
    host_name: string;
    movie_id?: string | null;
    preset_id: string;
    host_only_controls: boolean;
    max_participants: number;
    transport_mode: string;
  }) =>
    request<Room>('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateRoom: (code: string, payload: Partial<Room>) =>
    request<Room>(`/api/rooms/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  livekitToken: (code: string, participant_id: string, participant_name: string) =>
    request<{ token: string; url: string; room: string; identity: string }>(
      `/api/rooms/${encodeURIComponent(code)}/livekit-token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participant_id, participant_name, can_publish: true }),
      }
    ),
};

export function buildWsUrl(roomCode: string, participantId: string, name: string): string {
  const customWs = import.meta.env.VITE_WS_BASE as string | undefined;
  const base = customWs
    ? customWs.replace(/\/$/, '')
    : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  const qs = new URLSearchParams({ participant_id: participantId, name });
  return `${base}/ws/rooms/${encodeURIComponent(roomCode.toUpperCase())}?${qs}`;
}
