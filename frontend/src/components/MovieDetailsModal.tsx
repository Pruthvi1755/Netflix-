import React, { useState } from 'react';
import {
  Captions,
  Clock,
  Heart,
  ImagePlus,
  ListPlus,
  Play,
  ShieldCheck,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Movie, Playlist } from '../types';
import { api } from '../lib/api';
import { formatDuration } from '../lib/presets';

interface MovieDetailsModalProps {
  movie: Movie;
  playlists: Playlist[];
  onClose: () => void;
  onPlay: (movie: Movie) => void;
  onStartParty: (movie: Movie) => void;
  onUpdated: (movie: Movie) => void;
  onDeleted: (movieId: string) => void;
  onPlaylistsChanged: () => void;
}

export const MovieDetailsModal: React.FC<MovieDetailsModalProps> = ({
  movie,
  playlists,
  onClose,
  onPlay,
  onStartParty,
  onUpdated,
  onDeleted,
  onPlaylistsChanged,
}) => {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSubtitleUpload = async (file: File) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const label = file.name.replace(/\.[^.]+$/, '');
      await api.uploadSubtitle(movie.id, file, label, 'en');
      const refreshed = await api.getMovie(movie.id);
      onUpdated(refreshed);
      setStatusMsg('Subtitle track added (SRT automatically converted to WebVTT).');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Subtitle upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePosterUpload = async (file: File) => {
    setBusy(true);
    try {
      const updated = await api.uploadPoster(movie.id, file);
      onUpdated(updated);
      setStatusMsg('Poster updated.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Poster upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFav = async () => {
    const updated = await api.updateMovie(movie.id, { is_favourite: !movie.is_favourite });
    onUpdated(updated);
  };

  const handlePlaylistToggle = async (pl: Playlist) => {
    const exists = pl.movie_ids.includes(movie.id);
    if (exists) {
      await api.removeFromPlaylist(pl.id, movie.id);
    } else {
      await api.addToPlaylist(pl.id, movie.id);
    }
    onPlaylistsChanged();
    setStatusMsg(exists ? `Removed from "${pl.name}".` : `Added to "${pl.name}".`);
  };

  const handleDelete = async () => {
    if (!window.confirm(`Remove "${movie.title}" from your library?`)) return;
    await api.deleteMovie(movie.id);
    onDeleted(movie.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-3xl glass-strong rounded-3xl border border-white/10 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col animate-fade-in">
        {/* Header visual */}
        <div className="relative h-56 sm:h-64 shrink-0">
          <img
            src={movie.backdrop_url || movie.poster_url}
            alt={movie.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b12] via-[#0b0b12]/50 to-transparent" />
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full bg-black/60 hover:bg-white/20 text-white border border-white/15"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="absolute bottom-4 left-6 right-6">
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-white">
              {movie.title}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-zinc-300 mt-1.5">
              <span>{movie.year}</span>
              <span className="px-1.5 py-0.5 rounded border border-white/20 text-[11px] font-mono">
                {movie.maturity}
              </span>
              {movie.duration_seconds > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {formatDuration(movie.duration_seconds)}
                </span>
              )}
              {movie.rating > 0 && (
                <span className="inline-flex items-center gap-1 text-[#ecc581]">
                  <Star className="w-3.5 h-3.5 fill-[#ecc581]" />
                  {movie.rating.toFixed(1)}
                </span>
              )}
              <span className="text-zinc-400 font-mono text-[11px]">
                {movie.resolution_label}
              </span>
            </div>
          </div>
        </div>

        <div className="p-6 overflow-y-auto cinema-scrollbar space-y-5">
          {/* Primary CTAs */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => {
                onClose();
                onPlay(movie);
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#07070c] font-bold text-sm hover:bg-zinc-200 transition"
            >
              <Play className="w-4 h-4 fill-current" />
              Watch Now
            </button>
            <button
              onClick={() => {
                onClose();
                onStartParty(movie);
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#e53955] text-white font-semibold text-sm hover:bg-[#f25670] transition shadow-glow"
            >
              <Users className="w-4 h-4" />
              Host Watch Party
            </button>
            <button
              onClick={handleToggleFav}
              className={`p-2.5 rounded-full border transition ${
                movie.is_favourite
                  ? 'bg-[#e53955]/20 border-[#e53955]/50 text-[#ff8aa0]'
                  : 'bg-white/[0.06] border-white/10 text-zinc-200 hover:bg-white/15'
              }`}
              title="Toggle favourite"
            >
              <Heart className={`w-4 h-4 ${movie.is_favourite ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={handleDelete}
              className="ml-auto p-2.5 rounded-full bg-white/[0.05] hover:bg-red-500/20 border border-white/10 hover:border-red-400/40 text-zinc-400 hover:text-red-300 transition"
              title="Delete from library"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">{movie.description}</p>

          <div className="grid sm:grid-cols-2 gap-3 text-xs bg-white/[0.03] rounded-2xl p-4 border border-white/[0.06]">
            <div>
              <span className="text-zinc-500">Genres:</span>{' '}
              <span className="text-zinc-200">{movie.genres || '—'}</span>
            </div>
            <div>
              <span className="text-zinc-500">Director:</span>{' '}
              <span className="text-zinc-200">{movie.director || '—'}</span>
            </div>
            <div>
              <span className="text-zinc-500">Cast:</span>{' '}
              <span className="text-zinc-200">{movie.cast || '—'}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#ecc581]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{movie.license_note}</span>
            </div>
          </div>

          {/* Subtitles & Poster */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="bg-white/[0.03] rounded-2xl p-4 border border-white/[0.06]">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <Captions className="w-3.5 h-3.5 text-[#ecc581]" />
                  Subtitles ({movie.subtitles.length})
                </h4>
                <label className="text-[11px] font-semibold text-[#f25670] hover:text-[#ff8aa0] cursor-pointer">
                  + Add .SRT / .VTT
                  <input
                    type="file"
                    accept=".srt,.vtt"
                    className="hidden"
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleSubtitleUpload(f);
                    }}
                  />
                </label>
              </div>
              {movie.subtitles.length === 0 ? (
                <p className="text-xs text-zinc-500">No subtitles attached yet.</p>
              ) : (
                <ul className="space-y-1">
                  {movie.subtitles.map((s) => (
                    <li
                      key={s.id}
                      className="text-xs text-zinc-200 flex items-center justify-between px-2 py-1 rounded bg-white/[0.04]"
                    >
                      <span className="truncate">{s.label}</span>
                      <span className="text-[10px] font-mono text-zinc-500 uppercase">
                        {s.language}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white/[0.03] rounded-2xl p-4 border border-white/[0.06] flex flex-col justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5 mb-2">
                <ListPlus className="w-3.5 h-3.5 text-[#ecc581]" />
                Playlists
              </h4>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {playlists.map((pl) => {
                  const inList = pl.movie_ids.includes(movie.id);
                  return (
                    <button
                      key={pl.id}
                      onClick={() => handlePlaylistToggle(pl)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                        inList
                          ? 'bg-[#e53955]/20 border-[#e53955]/50 text-[#ff8aa0]'
                          : 'bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {inList ? '✓ ' : '+ '}
                      {pl.name}
                    </button>
                  );
                })}
                {playlists.length === 0 && (
                  <span className="text-xs text-zinc-500">Create a playlist in Playlists tab.</span>
                )}
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 hover:text-white cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                Replace poster image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePosterUpload(f);
                  }}
                />
              </label>
            </div>
          </div>

          {statusMsg && (
            <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-xl px-3 py-2">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
