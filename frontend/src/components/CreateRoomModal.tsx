import React, { useState } from 'react';
import { Lock, Radio, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api';
import { getDisplayName, setDisplayName } from '../lib/presets';
import { Movie, Room, StreamPreset } from '../types';

interface CreateRoomModalProps {
  presets: StreamPreset[];
  movies: Movie[];
  initialMovie?: Movie | null;
  livekitConfigured: boolean;
  onClose: () => void;
  onCreated: (room: Room) => void;
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  presets,
  movies,
  initialMovie,
  livekitConfigured,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState(
    initialMovie ? `${initialMovie.title} Screening` : 'Midnight Screening'
  );
  const [hostName, setHostName] = useState(getDisplayName());
  const [movieId, setMovieId] = useState<string>(initialMovie?.id || '');
  const [presetId, setPresetId] = useState('cinema_eco');
  const [hostOnly, setHostOnly] = useState(true);
  const [transportMode, setTransportMode] = useState<'auto' | 'p2p' | 'sfu'>('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      setDisplayName(hostName);
      const room = await api.createRoom({
        name: name.trim() || 'Midnight Screening',
        host_name: hostName.trim() || 'Host',
        movie_id: movieId || null,
        preset_id: presetId,
        host_only_controls: hostOnly,
        max_participants: 12,
        transport_mode: transportMode,
      });
      onCreated(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create room');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-xl glass-strong rounded-3xl border border-white/10 shadow-2xl overflow-hidden animate-fade-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#e53955]" />
            <h2 className="font-display font-bold text-lg text-white">
              Create Private Watch Party
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[84vh] overflow-y-auto cinema-scrollbar">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Room Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Your Display Name</label>
              <input
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Starting Feature (optional — you can also share screen or local file inside)
            </label>
            <select
              value={movieId}
              onChange={(e) => setMovieId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-cinema-900 border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
            >
              <option value="">Start empty (Screen Share / Local File)</option>
              {movies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.year})
                </option>
              ))}
            </select>
          </div>

          {/* Preset picker */}
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Target Streaming Preset (adaptive — not guaranteed)
            </label>
            <div className="space-y-1.5">
              {presets.map((p) => {
                const active = presetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPresetId(p.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2 rounded-xl border text-left transition ${
                      active
                        ? 'bg-[#e53955]/15 border-[#e53955]/60 text-white'
                        : 'bg-white/[0.03] border-white/[0.07] text-zinc-300 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold flex items-center gap-2">
                        {p.name}
                        <span className="text-[11px] font-mono text-zinc-400">{p.height}p</span>
                      </div>
                      <div className="text-[11px] text-zinc-400">{p.description}</div>
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0">
                      <div className="text-[#ecc581]">{p.total_bitrate_mbps} Mbps</div>
                      <div className="text-zinc-500">~{p.estimated_label}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Transport + Host Lock */}
          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-3">
              <div className="text-xs font-medium text-zinc-300 flex items-center gap-1.5 mb-2">
                <Radio className="w-3.5 h-3.5 text-emerald-400" /> Topology
              </div>
              <div className="flex gap-1">
                {(['auto', 'p2p', 'sfu'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTransportMode(t)}
                    className={`flex-1 py-1 rounded-lg text-[11px] font-mono uppercase border ${
                      transportMode === t
                        ? 'bg-white text-[#07070c] border-white font-bold'
                        : 'bg-white/[0.04] text-zinc-300 border-white/10'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-zinc-500 mt-1.5">
                Auto uses P2P for 2 peers & LiveKit SFU for 3+ ({livekitConfigured ? 'SFU ready' : 'SFU offline — configure LIVEKIT_URL'}).
              </p>
            </div>

            <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-3 flex flex-col justify-between">
              <div className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#ecc581]" /> Playback Controls
              </div>
              <label className="flex items-center justify-between cursor-pointer mt-2">
                <span className="text-xs text-zinc-300">Host-only controls</span>
                <input
                  type="checkbox"
                  checked={hostOnly}
                  onChange={(e) => setHostOnly(e.target.checked)}
                  className="accent-[#e53955] w-4 h-4"
                />
              </label>
              <p className="text-[10px] text-zinc-500 mt-1">
                Can be toggled live inside the room.
              </p>
            </div>
          </div>

          {error && (
            <div className="text-xs text-red-300 bg-red-500/15 border border-red-400/30 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-sm font-semibold shadow-glow disabled:opacity-60"
            >
              {busy ? 'Opening Room...' : 'Launch Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
