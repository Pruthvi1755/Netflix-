import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Cpu,
  Film,
  Heart,
  History,
  ListVideo,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ClientConfig,
  HealthInfo,
  Movie,
  Playlist,
  Room,
  WatchHistoryEntry,
} from './types';
import { api } from './lib/api';
import {
  FALLBACK_PRESETS,
  formatDuration,
  getDisplayName,
  getOrSetHostId,
  setDisplayName,
} from './lib/presets';
import { Navbar, NavTab } from './components/Navbar';
import { HeroBanner } from './components/HeroBanner';
import { CarouselRow } from './components/CarouselRow';
import { CustomPlayer } from './components/CustomPlayer';
import { AddMediaModal } from './components/AddMediaModal';
import { MovieDetailsModal } from './components/MovieDetailsModal';
import { CreateRoomModal } from './components/CreateRoomModal';
import { WatchPartyRoom } from './components/WatchPartyRoom';

export default function App() {
  const [tab, setTab] = useState<NavTab>('home');
  const [movies, setMovies] = useState<Movie[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [history, setHistory] = useState<WatchHistoryEntry[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [config, setConfig] = useState<ClientConfig | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [favOnly, setFavOnly] = useState(false);

  // Modals / Active views
  const [playingMovie, setPlayingMovie] = useState<Movie | null>(null);
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [showAddMedia, setShowAddMedia] = useState(false);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [partySeedMovie, setPartySeedMovie] = useState<Movie | null>(null);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);

  // Join room form
  const [joinCode, setJoinCode] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState(getDisplayName());
  const [joinError, setJoinError] = useState<string | null>(null);

  // New playlist form
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');

  const presets = config?.presets?.length ? config.presets : FALLBACK_PRESETS;

  const refreshAll = useCallback(async () => {
    try {
      setApiError(null);
      const [m, pl, h, rm, cfg, hl] = await Promise.all([
        api.listMovies(),
        api.listPlaylists(),
        api.listHistory(),
        api.listRooms(),
        api.config(),
        api.health(),
      ]);
      setMovies(m);
      setPlaylists(pl);
      setHistory(h);
      setRooms(rm);
      setConfig(cfg);
      setHealth(hl);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? `${err.message} — ensure the FastAPI backend is running on port 8000.`
          : 'Unable to reach AFTERDARK backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Handle invite link auto-join (`/?room=ABC123`)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) {
      api
        .getRoom(code)
        .then((rm) => setActiveRoom(rm))
        .catch(() => setJoinError(`Invite room "${code}" was not found.`));
    }
  }, []);

  const featuredMovie = useMemo(
    () => movies.find((m) => m.is_featured) || movies[0] || null,
    [movies]
  );

  const continueWatching = useMemo(
    () => movies.filter((m) => m.watch_position_seconds > 5 && !m.completed),
    [movies]
  );

  const favourites = useMemo(() => movies.filter((m) => m.is_favourite), [movies]);

  const allGenres = useMemo(() => {
    const set = new Set<string>(['All']);
    movies.forEach((m) => {
      m.genres
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)
        .forEach((g) => set.add(g));
    });
    return Array.from(set);
  }, [movies]);

  const filteredMovies = useMemo(() => {
    return movies.filter((m) => {
      if (favOnly && !m.is_favourite) return false;
      if (sourceFilter !== 'all' && m.source_type !== sourceFilter) return false;
      if (genreFilter !== 'All' && !m.genres.toLowerCase().includes(genreFilter.toLowerCase())) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${m.title} ${m.description} ${m.genres} ${m.director} ${m.cast}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [favOnly, genreFilter, movies, searchQuery, sourceFilter]);

  const handleToggleFavourite = async (movie: Movie) => {
    const updated = await api.updateMovie(movie.id, { is_favourite: !movie.is_favourite });
    setMovies((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    if (selectedMovie?.id === updated.id) setSelectedMovie(updated);
  };

  const handleStartParty = (movie?: Movie) => {
    setPartySeedMovie(movie || null);
    setShowCreateRoom(true);
  };

  const handleJoinRoomByCode = async (e?: React.FormEvent, explicitCode?: string) => {
    e?.preventDefault();
    setJoinError(null);
    const code = (explicitCode || joinCode).trim().toUpperCase();
    if (!code) {
      setJoinError('Enter a 6-character room code.');
      return;
    }
    try {
      setDisplayName(displayNameInput);
      const rm = await api.getRoom(code);
      setActiveRoom(rm);
      window.history.replaceState({}, '', `/?room=${rm.code}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Room not found');
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const pl = await api.createPlaylist(newPlaylistName.trim(), newPlaylistDesc.trim());
    setPlaylists((prev) => [pl, ...prev]);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
  };

  if (activeRoom) {
    return (
      <WatchPartyRoom
        initialRoom={activeRoom}
        movies={movies}
        config={config}
        presets={presets}
        onLeave={() => {
          setActiveRoom(null);
          window.history.replaceState({}, '', '/');
          refreshAll();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#06060a] text-zinc-100 flex flex-col">
      <Navbar
        activeTab={tab}
        onTabChange={setTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenAddMedia={() => setShowAddMedia(true)}
        onOpenCreateRoom={() => handleStartParty()}
        health={health}
      />

      <main className="flex-1 pb-20">
        {apiError && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-24">
            <div className="rounded-2xl bg-red-500/15 border border-red-400/35 px-4 py-3 text-sm text-red-200 flex items-center justify-between gap-4">
              <span>{apiError}</span>
              <button
                onClick={refreshAll}
                className="px-3 py-1 rounded-full bg-red-500/25 hover:bg-red-500/40 text-xs font-semibold"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* HOME VIEW */}
        {tab === 'home' && (
          <>
            {loading ? (
              <div className="min-h-[75vh] flex items-center justify-center">
                <div className="flex flex-col items-center gap-3 text-zinc-400">
                  <div className="w-10 h-10 rounded-full border-2 border-[#e53955] border-t-transparent animate-spin" />
                  <span className="font-mono text-xs tracking-widest uppercase">
                    Warming up projector...
                  </span>
                </div>
              </div>
            ) : (
              featuredMovie && (
                <HeroBanner
                  movie={featuredMovie}
                  onPlay={setPlayingMovie}
                  onStartParty={handleStartParty}
                  onToggleFavourite={handleToggleFavourite}
                  onOpenDetails={setSelectedMovie}
                />
              )
            )}

            <div className="-mt-8 relative z-10 space-y-2">
              {continueWatching.length > 0 && (
                <CarouselRow
                  title="Continue Watching"
                  subtitle="Pick up right where the credits paused"
                  movies={continueWatching}
                  onPlay={setPlayingMovie}
                  onStartParty={handleStartParty}
                  onToggleFavourite={handleToggleFavourite}
                  onSelectMovie={setSelectedMovie}
                  showProgress
                />
              )}

              <CarouselRow
                title="Featured Open Cinema"
                subtitle="Authorized Creative Commons & test reels — ready for instant watch parties"
                movies={movies}
                onPlay={setPlayingMovie}
                onStartParty={handleStartParty}
                onToggleFavourite={handleToggleFavourite}
                onSelectMovie={setSelectedMovie}
              />

              {favourites.length > 0 && (
                <CarouselRow
                  title="Your Favourites"
                  movies={favourites}
                  onPlay={setPlayingMovie}
                  onStartParty={handleStartParty}
                  onToggleFavourite={handleToggleFavourite}
                  onSelectMovie={setSelectedMovie}
                />
              )}

              {/* Smart Data-Saving Presets Showcase */}
              <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-8">
                <div className="glass-panel rounded-3xl p-6 sm:p-8 border border-white/[0.08]">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.2em] text-[#ecc581] mb-2">
                        <Cpu className="w-3.5 h-3.5" />
                        Smart Data-Saving Engine · Apple M1 Optimized
                      </span>
                      <h2 className="font-display font-bold text-2xl sm:text-3xl text-white">
                        Adaptive Streaming Presets
                      </h2>
                      <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
                        WebRTC prioritizes AV1 → VP9 → hardware H.264 with Opus audio and 24–30 FPS cinematic pacing. Values below are targets — live rates adjust dynamically and are measured via <code className="text-zinc-200">getStats()</code>.
                      </p>
                    </div>
                    <button
                      onClick={() => handleStartParty()}
                      className="self-start md:self-auto flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-sm font-semibold shadow-glow transition"
                    >
                      <Sparkles className="w-4 h-4" />
                      Launch Watch Party
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {presets.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 hover:border-[#e53955]/45 transition"
                      >
                        <div className="text-xs font-mono text-[#ecc581] mb-1">
                          {p.height}p · {p.target_fps} FPS
                        </div>
                        <div className="font-display font-bold text-lg text-white mb-1">
                          {p.name}
                        </div>
                        <div className="text-xl font-mono font-semibold text-[#ff8aa0]">
                          {p.total_bitrate_mbps} Mbps
                        </div>
                        <div className="text-xs font-mono text-zinc-400 mb-2">
                          Est. ~{p.estimated_label}
                        </div>
                        <p className="text-xs text-zinc-500">{p.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          </>
        )}

        {/* LIBRARY VIEW */}
        {tab === 'library' && (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-28 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-white">
                  Personal Library
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Manage authorized movie URLs, local uploads, subtitles, favourites, and watch history.
                </p>
              </div>
              <button
                onClick={() => setShowAddMedia(true)}
                className="self-start sm:self-auto flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-sm font-semibold shadow-glow"
              >
                <Plus className="w-4 h-4" />
                Add Movie or URL
              </button>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by title, director, cast..."
                  className="w-full pl-10 pr-4 py-2 rounded-full bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
                />
              </div>
              <select
                value={genreFilter}
                onChange={(e) => setGenreFilter(e.target.value)}
                className="px-4 py-2 rounded-full bg-cinema-900 border border-white/10 text-sm text-zinc-200"
              >
                {allGenres.map((g) => (
                  <option key={g} value={g}>
                    {g === 'All' ? 'All Genres' : g}
                  </option>
                ))}
              </select>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="px-4 py-2 rounded-full bg-cinema-900 border border-white/10 text-sm text-zinc-200"
              >
                <option value="all">All Sources</option>
                <option value="url">Stream URL</option>
                <option value="uploaded">Uploaded File</option>
              </select>
              <button
                onClick={() => setFavOnly((v) => !v)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border transition ${
                  favOnly
                    ? 'bg-[#e53955]/20 border-[#e53955]/50 text-[#ff8aa0]'
                    : 'bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <Heart className={`w-4 h-4 ${favOnly ? 'fill-current' : ''}`} />
                Favourites
              </button>
            </div>

            {/* Grid */}
            {filteredMovies.length === 0 ? (
              <div className="glass-panel rounded-3xl p-12 text-center">
                <Film className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
                <p className="text-zinc-300 font-medium">No movies match your filters.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {filteredMovies.map((m) => (
                  <article
                    key={m.id}
                    onClick={() => setSelectedMovie(m)}
                    className="group cursor-pointer"
                  >
                    <div className="relative aspect-[2/3] rounded-2xl overflow-hidden bg-cinema-900 border border-white/[0.08] shadow-card group-hover:scale-[1.03] group-hover:border-white/25 transition-all">
                      <img
                        src={m.poster_url || '/posters/personal-default.svg'}
                        alt={m.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-2 right-2">
                        <span className="px-2 py-0.5 rounded bg-black/65 text-[10px] font-mono text-zinc-200 border border-white/10">
                          {m.resolution_label || 'HD'}
                        </span>
                      </div>
                    </div>
                    <h3 className="mt-2 font-semibold text-sm text-zinc-100 truncate">
                      {m.title}
                    </h3>
                    <p className="text-xs text-zinc-400">
                      {m.year} {m.subtitles.length > 0 ? '· CC' : ''}
                    </p>
                  </article>
                ))}
              </div>
            )}

            {/* Watch History */}
            {history.length > 0 && (
              <div className="pt-8">
                <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mb-4">
                  <History className="w-5 h-5 text-[#ecc581]" />
                  Recent Watch History
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {history.slice(0, 6).map((h) => (
                    <div
                      key={h.id}
                      onClick={() => {
                        const found = movies.find((m) => m.id === h.movie_id);
                        if (found) setPlayingMovie(found);
                      }}
                      className="flex items-center gap-3 p-3 rounded-2xl glass-panel hover:bg-white/[0.08] cursor-pointer transition"
                    >
                      <img
                        src={h.poster_url || '/posters/personal-default.svg'}
                        alt={h.movie_title}
                        className="w-12 h-16 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-white truncate">
                          {h.movie_title}
                        </div>
                        <div className="text-xs font-mono text-zinc-400 flex items-center gap-1.5 mt-0.5">
                          <Clock className="w-3 h-3" />
                          {formatDuration(h.position_seconds)}
                          {h.room_code ? ` · Room ${h.room_code}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* PLAYLISTS VIEW */}
        {tab === 'playlists' && (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-28 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-white">
                  Playlists
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Curate themed double features and watch-party lineups.
                </p>
              </div>
              <form onSubmit={handleCreatePlaylist} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="New playlist name..."
                  className="px-4 py-2 rounded-full bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" /> Create
                </button>
              </form>
            </div>

            {playlists.length === 0 ? (
              <div className="glass-panel rounded-3xl p-12 text-center">
                <ListVideo className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
                <p className="text-zinc-300">No playlists yet. Create your first lineup above.</p>
              </div>
            ) : (
              <div className="space-y-8">
                {playlists.map((pl) => {
                  const plMovies = pl.movie_ids
                    .map((id) => movies.find((m) => m.id === id))
                    .filter(Boolean) as Movie[];
                  return (
                    <div key={pl.id} className="glass-panel rounded-3xl p-5 sm:p-6">
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <div>
                          <h2 className="font-display font-bold text-xl text-white">{pl.name}</h2>
                          {pl.description && (
                            <p className="text-xs text-zinc-400 mt-0.5">{pl.description}</p>
                          )}
                        </div>
                        <button
                          onClick={async () => {
                            await api.deletePlaylist(pl.id);
                            setPlaylists((prev) => prev.filter((item) => item.id !== pl.id));
                          }}
                          className="p-2 rounded-full bg-white/[0.05] hover:bg-red-500/20 text-zinc-400 hover:text-red-300 transition"
                          title="Delete playlist"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {plMovies.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-4">
                          Empty playlist — open any movie's details to add it here.
                        </p>
                      ) : (
                        <CarouselRow
                          title=""
                          movies={plMovies}
                          onPlay={setPlayingMovie}
                          onStartParty={handleStartParty}
                          onToggleFavourite={handleToggleFavourite}
                          onSelectMovie={setSelectedMovie}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* WATCH PARTY LOBBY */}
        {tab === 'rooms' && (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-28 space-y-8">
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Host */}
              <div className="glass-panel rounded-3xl p-7 border border-white/[0.09] flex flex-col justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e53955]/15 border border-[#e53955]/35 text-[#ff8aa0] text-xs font-mono mb-4">
                    Private Screening Room
                  </span>
                  <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-white mb-2">
                    Watch Together, In Sync.
                  </h1>
                  <p className="text-sm text-zinc-400 leading-relaxed mb-6">
                    Direct WebRTC P2P for duos, automatic LiveKit SFU scaling for groups. Share your screen, window, browser tab with audio, or local video files with live <code className="text-zinc-200">getStats()</code> analytics and session data budgets.
                  </p>
                </div>
                <button
                  onClick={() => handleStartParty()}
                  className="self-start flex items-center gap-2 px-6 py-3 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white font-semibold text-sm shadow-glow"
                >
                  <Sparkles className="w-4 h-4" />
                  Create Watch Party Room
                </button>
              </div>

              {/* Join */}
              <form
                onSubmit={handleJoinRoomByCode}
                className="glass-panel rounded-3xl p-7 border border-white/[0.09] space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#ecc581]" />
                  <h2 className="font-display font-bold text-2xl text-white">Join with Room Code</h2>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Your Display Name</label>
                  <input
                    type="text"
                    value={displayNameInput}
                    onChange={(e) => setDisplayNameInput(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Room Code</label>
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="e.g. A7K92P"
                    maxLength={8}
                    className="w-full px-4 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-lg font-mono tracking-[0.22em] text-white uppercase focus:outline-none focus:border-[#e53955]"
                  />
                </div>
                {joinError && (
                  <p className="text-xs text-red-300 bg-red-500/15 border border-red-400/30 rounded-xl px-3 py-2">
                    {joinError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-full bg-white text-[#07070c] hover:bg-zinc-200 font-bold text-sm transition"
                >
                  Enter Screening Room
                </button>
              </form>
            </div>

            {/* Recent Rooms */}
            <div>
              <h2 className="font-display font-bold text-xl text-white mb-4">
                Active & Recent Rooms
              </h2>
              {rooms.length === 0 ? (
                <p className="text-sm text-zinc-500">No rooms created yet. Launch one above!</p>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {rooms.map((rm) => (
                    <div
                      key={rm.code}
                      className="glass-panel rounded-2xl p-5 border border-white/[0.08] flex flex-col justify-between gap-4 hover:border-white/20 transition"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-mono text-xs text-[#ecc581] px-2 py-0.5 rounded bg-[#ecc581]/10 border border-[#ecc581]/20">
                            {rm.code}
                          </span>
                          <span className="text-xs font-mono text-zinc-400">
                            {rm.participant_count || 0} online
                          </span>
                        </div>
                        <h3 className="font-display font-bold text-lg text-white mt-1.5">
                          {rm.name}
                        </h3>
                        <p className="text-xs text-zinc-400">
                          Host: {rm.host_name} · Preset: {rm.preset_id.replace('_', ' ')}
                        </p>
                      </div>
                      <button
                        onClick={() => handleJoinRoomByCode(undefined, rm.code)}
                        className="w-full py-2 rounded-full bg-white/[0.08] hover:bg-[#e53955] text-white text-xs font-semibold transition"
                      >
                        Rejoin Room
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.07] py-6 px-4 sm:px-6 lg:px-10 text-xs text-zinc-500">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-zinc-200 tracking-widest">
              AFTER<span className="text-[#e53955]">DARK</span>
            </span>
            <span>· Private Cinema & WebRTC Watch Party</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1 text-zinc-400">
              <ShieldCheck className="w-3.5 h-3.5 text-[#ecc581]" />
              Authorized media only · Zero DRM bypass
            </span>
            {health && (
              <span className="font-mono text-[11px] text-zinc-500">
                DB:{health.database} · Cache:{health.session_store}
              </span>
            )}
          </div>
        </div>
      </footer>

      {/* Standalone Fullscreen Theatre Player Modal */}
      {playingMovie && (
        <div className="fixed inset-0 z-50 bg-black">
          <CustomPlayer
            src={playingMovie.video_url}
            poster={playingMovie.backdrop_url || playingMovie.poster_url}
            title={playingMovie.title}
            subtitle={playingMovie.tagline}
            subtitles={playingMovie.subtitles}
            initialPosition={playingMovie.completed ? 0 : playingMovie.watch_position_seconds}
            onClose={() => {
              setPlayingMovie(null);
              refreshAll();
            }}
            onProgress={(pos, dur, delta) => {
              api
                .updateProgress(playingMovie.id, {
                  position_seconds: pos,
                  duration_seconds: dur,
                  watched_delta_seconds: delta,
                })
                .catch(() => {});
            }}
          />
        </div>
      )}

      {/* Modals */}
      {showAddMedia && (
        <AddMediaModal
          maxUploadMb={config?.max_upload_mb || 512}
          onClose={() => setShowAddMedia(false)}
          onAdded={(m) => {
            setMovies((prev) => [m, ...prev]);
            setTab('library');
          }}
        />
      )}

      {selectedMovie && (
        <MovieDetailsModal
          movie={selectedMovie}
          playlists={playlists}
          onClose={() => setSelectedMovie(null)}
          onPlay={setPlayingMovie}
          onStartParty={handleStartParty}
          onUpdated={(m) => {
            setMovies((prev) => prev.map((item) => (item.id === m.id ? m : item)));
            setSelectedMovie(m);
          }}
          onDeleted={(id) => setMovies((prev) => prev.filter((item) => item.id !== id))}
          onPlaylistsChanged={() => api.listPlaylists().then(setPlaylists)}
        />
      )}

      {showCreateRoom && (
        <CreateRoomModal
          presets={presets}
          movies={movies}
          initialMovie={partySeedMovie}
          livekitConfigured={Boolean(config?.livekit_configured)}
          onClose={() => setShowCreateRoom(false)}
          onCreated={(rm) => {
            getOrSetHostId(rm.code, rm.host_id);
            setShowCreateRoom(false);
            setActiveRoom(rm);
            window.history.replaceState({}, '', `/?room=${rm.code}`);
          }}
        />
      )}
    </div>
  );
}
