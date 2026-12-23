import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Heart, Play, Star, Users } from 'lucide-react';
import { Movie } from '../types';
import { formatDuration } from '../lib/presets';

interface CarouselRowProps {
  title: string;
  subtitle?: string;
  movies: Movie[];
  onPlay: (movie: Movie) => void;
  onStartParty: (movie: Movie) => void;
  onToggleFavourite: (movie: Movie) => void;
  onSelectMovie: (movie: Movie) => void;
  showProgress?: boolean;
}

export const CarouselRow: React.FC<CarouselRowProps> = ({
  title,
  subtitle,
  movies,
  onPlay,
  onStartParty,
  onToggleFavourite,
  onSelectMovie,
  showProgress = false,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (!movies.length) return null;

  const scrollByAmount = (dir: number) => {
    scrollerRef.current?.scrollBy({ left: dir * 560, behavior: 'smooth' });
  };

  return (
    <section className="relative max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-5">
      <div className="flex items-end justify-between mb-3.5">
        <div>
          <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
            {title}
          </h2>
          {subtitle && <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="hidden sm:flex items-center gap-1.5">
          <button
            onClick={() => scrollByAmount(-1)}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 border border-white/[0.08] transition"
            aria-label="Scroll left"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => scrollByAmount(1)}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 border border-white/[0.08] transition"
            aria-label="Scroll right"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex gap-4 overflow-x-auto no-scrollbar pb-3 snap-x snap-mandatory"
      >
        {movies.map((movie) => {
          const pct =
            movie.duration_seconds > 0
              ? Math.min(100, (movie.watch_position_seconds / movie.duration_seconds) * 100)
              : 0;
          return (
            <article
              key={movie.id}
              onClick={() => onSelectMovie(movie)}
              className="group relative w-[180px] sm:w-[215px] lg:w-[235px] shrink-0 snap-start cursor-pointer"
            >
              <div className="relative aspect-[2/3] rounded-2xl overflow-hidden bg-cinema-900 border border-white/[0.07] shadow-card transition-all duration-300 group-hover:scale-[1.03] group-hover:border-white/25 group-hover:shadow-glow">
                <img
                  src={movie.poster_url || '/posters/personal-default.svg'}
                  alt={movie.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#06060a]/95 via-transparent to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

                {/* Top badges */}
                <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md text-[10px] font-mono text-zinc-200 border border-white/10">
                    {movie.resolution_label || 'HD'}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavourite(movie);
                    }}
                    className={`p-1.5 rounded-full backdrop-blur-md border transition ${
                      movie.is_favourite
                        ? 'bg-[#e53955]/30 border-[#e53955]/60 text-[#ff8aa0]'
                        : 'bg-black/45 border-white/10 text-zinc-300 opacity-0 group-hover:opacity-100'
                    }`}
                    title="Favourite"
                  >
                    <Heart className={`w-3.5 h-3.5 ${movie.is_favourite ? 'fill-current' : ''}`} />
                  </button>
                </div>

                {/* Hover quick actions */}
                <div className="absolute inset-x-2.5 bottom-3 flex flex-col gap-2 translate-y-1 group-hover:translate-y-0 transition-transform">
                  <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlay(movie);
                      }}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-xl bg-white text-[#07070c] text-xs font-bold hover:bg-zinc-200 transition"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Play
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartParty(movie);
                      }}
                      className="p-1.5 rounded-xl bg-[#e53955] text-white hover:bg-[#f25670] transition"
                      title="Start Watch Party"
                    >
                      <Users className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {showProgress && pct > 0 && (
                    <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-[#e53955] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-2.5 px-0.5">
                <h3 className="font-semibold text-sm text-zinc-100 truncate group-hover:text-white transition">
                  {movie.title}
                </h3>
                <div className="flex items-center gap-2 text-xs text-zinc-400 mt-0.5">
                  <span>{movie.year}</span>
                  {movie.duration_seconds > 0 && (
                    <span>· {formatDuration(movie.duration_seconds)}</span>
                  )}
                  {movie.rating > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[#ecc581] ml-auto">
                      <Star className="w-3 h-3 fill-[#ecc581]" />
                      {movie.rating.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
