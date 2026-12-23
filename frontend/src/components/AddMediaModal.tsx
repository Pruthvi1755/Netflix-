import React, { useState } from 'react';
import { Film, Globe, ShieldCheck, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import { Movie } from '../types';

interface AddMediaModalProps {
  maxUploadMb: number;
  onClose: () => void;
  onAdded: (movie: Movie) => void;
}

export const AddMediaModal: React.FC<AddMediaModalProps> = ({
  maxUploadMb,
  onClose,
  onAdded,
}) => {
  const [mode, setMode] = useState<'url' | 'upload'>('url');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [genres, setGenres] = useState('Drama, Indie');
  const [year, setYear] = useState(new Date().getFullYear());
  const [videoUrl, setVideoUrl] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [licenseNote, setLicenseNote] = useState('Authorized personal media');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Please enter a movie title.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'url') {
        if (!videoUrl.trim()) {
          setError('Please enter an authorized video URL (.mp4, .webm, etc.).');
          setBusy(false);
          return;
        }
        const created = await api.createMovie({
          title: title.trim(),
          description: description.trim(),
          genres: genres.trim(),
          year: Number(year) || 2024,
          video_url: videoUrl.trim(),
          poster_url: posterUrl.trim() || '/posters/personal-default.svg',
          backdrop_url: posterUrl.trim() || '/posters/personal-default.svg',
          source_type: 'url',
          license_note: licenseNote.trim() || 'Authorized media URL',
        });
        onAdded(created);
        onClose();
      } else {
        if (!file) {
          setError('Please choose a video file to upload.');
          setBusy(false);
          return;
        }
        const form = new FormData();
        form.append('file', file);
        form.append('title', title.trim());
        form.append('description', description.trim());
        form.append('genres', genres.trim());
        form.append('year', String(year));
        form.append('license_note', licenseNote.trim());
        const created = await api.uploadMovie(form);
        onAdded(created);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add media');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
      <div className="w-full max-w-lg glass-strong rounded-3xl border border-white/10 shadow-2xl overflow-hidden animate-fade-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Film className="w-5 h-5 text-[#e53955]" />
            <h2 className="font-display font-bold text-lg text-white">Add to Library</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto cinema-scrollbar">
          {/* Source Switch */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-white/[0.05] border border-white/[0.07]">
            <button
              type="button"
              onClick={() => setMode('url')}
              className={`flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-semibold transition ${
                mode === 'url' ? 'bg-white text-[#07070c]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Globe className="w-4 h-4" /> Video URL
            </button>
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-semibold transition ${
                mode === 'upload' ? 'bg-white text-[#07070c]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Upload className="w-4 h-4" /> Upload File
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-zinc-400 mb-1">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Midnight Screening"
                className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Year</label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
              />
            </div>
          </div>

          {mode === 'url' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Supported Direct Video URL
                </label>
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://example.com/movie.mp4"
                  className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Poster Image URL (optional)
                </label>
                <input
                  type="url"
                  value={posterUrl}
                  onChange={(e) => setPosterUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Video File (.mp4, .webm, .mkv, .mov — max {maxUploadMb} MB)
              </label>
              <label className="flex flex-col items-center justify-center p-5 rounded-2xl border-2 border-dashed border-white/15 hover:border-[#e53955]/60 bg-white/[0.03] cursor-pointer transition text-center">
                <Upload className="w-6 h-6 text-[#ecc581] mb-1.5" />
                <span className="text-sm text-zinc-200 font-medium">
                  {file ? file.name : 'Click to pick a local video file'}
                </span>
                <span className="text-xs text-zinc-500 mt-0.5">
                  Tip: For multi-GB films on M1 8 GB, stream directly inside a Watch Party room without uploading.
                </span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,.mkv,.m4v"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setFile(picked);
                    if (picked && !title) {
                      setTitle(picked.name.replace(/\.[^.]+$/, '').replace(/[._-]+/g, ' '));
                    }
                  }}
                />
              </label>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Genres (comma separated)
            </label>
            <input
              type="text"
              value={genres}
              onChange={(e) => setGenres(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Synopsis</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description..."
              className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Authorization / License Note
            </label>
            <input
              type="text"
              value={licenseNote}
              onChange={(e) => setLicenseNote(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-[#e53955]"
            />
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#ecc581]/90 bg-[#ecc581]/10 border border-[#ecc581]/20 rounded-xl px-3 py-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Authorized media only. AFTERDARK never decrypts or bypasses DRM protection.</span>
          </div>

          {error && (
            <div className="text-xs text-red-300 bg-red-500/15 border border-red-400/30 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-sm font-semibold disabled:opacity-60 shadow-glow"
            >
              {busy ? 'Adding...' : 'Add Movie'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
