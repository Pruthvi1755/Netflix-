import React from 'react';
import { Clock, Heart, Play, ShieldCheck, Star, Users } from 'lucide-react';
import { Movie } from '../types';
import { formatDuration } from '../lib/presets';

interface HeroBannerProps {
  movie: Movie;
  onPlay: (movie: Movie) => void;
  onStartParty: (movie: Movie) => void;
  onToggleFavourite: (movie: Movie) => void;
  onOpenDetails: (movie: Movie) => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  movie,
  onPlay,
  onStartParty,
  onToggleFavourite,
  onOpenDetails,
}) => {
  const genres = movie.genres
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean);

  return (
    <section className="relative w-full min-h-[72vh] lg:min-h-[82vh] flex items-end overflow-hidden pt-28 pb-14 sm:pb-20">
      {/* Backdrop */}
      <div className="absolute inset-0">
        <img
          src={movie.backdrop_url || movie.poster_url}
          alt={movie.title}
          className="w-full h-full object-cover scale-[1.01] transition-transform duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#06060a] via-[#06060a]/78 to-[#06060a]/20" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#06060a] via-transparent to-[#06060a]/65" />
      </div>

      {/* Content */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="max-w-2xl animate-fade-in">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e53955]/20 border border-[#e53955]/45 text-[#ff8aa0] text-[11px] font-mono font-semibold tracking-wider uppercase">
              Featured Screening
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/10 text-zinc-200 text-[11px] font-mono">
              {movie.resolution_label || '1080p'} · {movie.video_codec?.toUpperCase() || 'WEBRTC'}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-[#ecc581]">
              <ShieldCheck className="w-3.5 h-3.5" />
              {movie.license_note}
            </span>
          </div>

          <h1 className="font-display font-extrabold text-4xl sm:text-6xl lg:text-7xl tracking-tight text-white leading-[0.98] mb-3 drop-shadow-2xl">
            {movie.title}
          </h1>

          {movie.tagline && (
            <p className="text-base sm:text-lg text-[#ecc581] font-medium mb-3">
              {movie.tagline}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-zinc-300 mb-5">
            {movie.rating > 0 && (
              <span className="inline-flex items-center gap-1 text-[#ecc581] font-semibold">
                <Star className="w-4 h-4 fill-[#ecc581]" />
                {movie.rating.toFixed(1)}
              </span>
            )}
            <span>{movie.year}</span>
            <span className="px-1.5 py-0.5 rounded border border-white/25 text-[11px] font-mono text-zinc-200">
              {movie.maturity}
            </span>
            {movie.duration_seconds > 0 && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-zinc-400" />
                {formatDuration(movie.duration_seconds)}
              </span>
            )}
            {genres.slice(0, 3).map((g) => (
              <span key={g} className="text-zinc-400">
                {g}
              </span>
            ))}
          </div>

          <p className="text-sm sm:text-base text-zinc-300/90 leading-relaxed max-w-xl mb-7 line-clamp-3">
            {movie.description}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => onPlay(movie)}
              className="flex items-center gap-2 px-6 py-3 rounded-full bg-white text-[#07070c] hover:bg-zinc-200 font-bold text-sm transition shadow-xl active:scale-95"
            >
              <Play className="w-4 h-4 fill-current" />
              {movie.watch_position_seconds > 10 && !movie.completed
                ? `Resume ${formatDuration(movie.watch_position_seconds)}`
                : 'Watch Now'}
            </button>

            <button
              onClick={() => onStartParty(movie)}
              className="flex items-center gap-2 px-5 py-3 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white font-semibold text-sm transition shadow-glow active:scale-95"
            >
              <Users className="w-4 h-4" />
              Watch Party
            </button>

            <button
              onClick={() => onToggleFavourite(movie)}
              className={`p-3 rounded-full border transition active:scale-95 ${
                movie.is_favourite
                  ? 'bg-[#e53955]/20 border-[#e53955]/50 text-[#f25670]'
                  : 'glass-panel text-zinc-200 hover:bg-white/10'
              }`}
              title={movie.is_favourite ? 'Remove from favourites' : 'Add to favourites'}
            >
              <Heart className={`w-4.5 h-4.5 ${movie.is_favourite ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={() => onOpenDetails(movie)}
              className="px-4 py-3 rounded-full glass-panel hover:bg-white/10 text-zinc-200 text-sm font-medium transition"
            >
              Details & Subtitles
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
