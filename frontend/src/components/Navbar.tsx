import React, { useEffect, useState } from 'react';
import {
  Film,
  Home,
  Library,
  ListVideo,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { HealthInfo } from '../types';

export type NavTab = 'home' | 'library' | 'playlists' | 'rooms';

interface NavbarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenAddMedia: () => void;
  onOpenCreateRoom: () => void;
  health: HealthInfo | null;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  onOpenAddMedia,
  onOpenCreateRoom,
  health,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 28);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'library', label: 'Library', icon: <Library className="w-4 h-4" /> },
    { id: 'playlists', label: 'Playlists', icon: <ListVideo className="w-4 h-4" /> },
    { id: 'rooms', label: 'Watch Party', icon: <Users className="w-4 h-4" /> },
  ];

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-all duration-300 ${
        scrolled
          ? 'bg-[#06060a]/90 backdrop-blur-xl border-b border-white/[0.08] py-3'
          : 'bg-gradient-to-b from-[#06060a]/95 via-[#06060a]/65 to-transparent py-4'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-10 flex items-center justify-between gap-2 lg:gap-4">
        {/* Brand */}
        <button
          onClick={() => onTabChange('home')}
          className="flex items-center gap-2.5 shrink-0 group focus:outline-none"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#e53955] to-[#8f162e] flex items-center justify-center shadow-glow ring-1 ring-white/15 group-hover:scale-105 transition-transform">
            <Film className="w-4.5 h-4.5 text-white" strokeWidth={2.2} />
          </div>
          <div className="flex flex-col items-start leading-none">
            <span className="font-display font-extrabold tracking-[0.14em] text-base sm:text-lg text-white">
              AFTER<span className="text-[#f25670]">DARK</span>
            </span>
            <span className="text-[9px] font-mono tracking-[0.22em] text-[#ecc581]/80 uppercase">
              Private Cinema
            </span>
          </div>
        </button>

        {/* Nav Links */}
        <nav className="hidden lg:flex items-center gap-1 rounded-full bg-white/[0.04] p-1 border border-white/[0.07]">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium transition-all ${
                  active
                    ? 'bg-white text-[#09090f] shadow-sm'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Search */}
          <div className="hidden lg:flex items-center relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (activeTab !== 'library' && e.target.value.trim()) {
                  onTabChange('library');
                }
              }}
              placeholder="Search films, genres, directors..."
              className="w-56 xl:w-64 pl-9 pr-8 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-[#e53955]/70 focus:bg-white/[0.1] transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={() => setMobileSearchOpen((v) => !v)}
            className="lg:hidden p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/[0.08]"
            aria-label="Search"
          >
            <Search className="w-4 h-4" />
          </button>

          {health && (
            <div
              className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/20 text-[11px] font-mono text-emerald-300"
              title={`DB: ${health.database} · Sessions: ${health.session_store} · FFmpeg: ${
                health.ffmpeg.ffmpeg_available ? 'Ready' : 'Not installed'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse-soft" />
              <span>{health.livekit_configured ? 'P2P + SFU' : 'P2P READY'}</span>
            </div>
          )}

          <button
            onClick={onOpenAddMedia}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-xs font-semibold text-zinc-100 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Media</span>
          </button>

          <button
            onClick={onOpenCreateRoom}
            className="flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-xs sm:text-sm font-semibold shadow-glow transition active:scale-95"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Host Party</span>
            <span className="sm:hidden">Party</span>
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Nav + Search */}
      <div className="lg:hidden px-4 pt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium shrink-0 border ${
                active
                  ? 'bg-white text-[#09090f] border-white'
                  : 'bg-white/[0.05] text-zinc-300 border-white/[0.08]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {mobileSearchOpen && (
        <div className="lg:hidden px-4 pt-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (activeTab !== 'library' && e.target.value.trim()) onTabChange('library');
              }}
              placeholder="Search movies..."
              className="w-full pl-9 pr-9 py-2 rounded-xl bg-cinema-900 border border-white/15 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-[#e53955]"
            />
            <button
              onClick={() => {
                onSearchChange('');
                setMobileSearchOpen(false);
              }}
              className="absolute right-2.5 top-2.5 text-zinc-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
