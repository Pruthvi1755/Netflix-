# AFTERDARK — Private Cinema & Watch Party

AFTERDARK is a full-stack private cinema and low-data WebRTC watch party web application built with **React, TypeScript, Vite, Tailwind CSS, Python, FastAPI, WebSockets, WebRTC, LiveKit SFU, PostgreSQL, Redis, FFmpeg, and STUN/TURN (`coturn`)**.

It is tuned for smooth, low-memory operation on **Apple Silicon MacBook Air M1 (8 GB RAM)** and uses **authorized media only** (no DRM circumvention).

---

## Features

- **OTT-Style Cinematic UI**: Dark obsidian palette, crimson-rose & champagne-gold accents, immersive hero banner, horizontal content carousels, glass effects, responsive desktop/tablet/mobile layouts, and custom fullscreen theatre player.
- **Watch Party Rooms**:
  - Private rooms with shareable invite links (`/?room=CODE`) and 6-character codes.
  - Screen / window / browser tab sharing with audio capture where browser & OS permissions support it.
  - Direct local video file streaming via `HTMLVideoElement.captureStream()` (avoids uploading huge files to RAM/disk).
  - Synchronized play, pause, seek, and playback speed.
  - Real-time text chat, floating emoji reactions, and optional **Opus** voice chat.
  - Host controls: room lock, host-only sync toggle, force mute, promote host, and kick.
- **High-Quality, Low-Data WebRTC Streaming**:
  - Codec preference order: **AV1 → VP9 → hardware-accelerated H.264**, with automatic browser fallback.
  - **Opus** audio compression tuned with in-band FEC, stereo, and DTX.
  - 5 selectable streaming presets (targets, dynamically adapted based on motion, network, and device capability):

| Mode | Resolution Target | Total Bitrate Target | Estimated Data / Hour |
|---|---|---|---|
| Data Saver | 480p | 0.5 Mbps | 225 MB |
| Balanced | 720p | 0.8 Mbps | 360 MB |
| Cinema Eco | 1080p | 1.2 Mbps | 540 MB |
| Cinema HD | 1080p | 2.5 Mbps | 1.13 GB |
| Cinema Ultra | 1080p | 5.0 Mbps | 2.25 GB |

- **Live Streaming Analytics (`getStats()`)**:
  - Toggleable overlay (`A` key or **Stats** button) strictly separating **Measured (`RTCPeerConnection.getStats()`)** from **Estimated** figures.
  - Tracks actual resolution, FPS, video/audio codec, current bitrate, upload/download speeds, total bytes sent/received, estimated MB/hr, estimated remaining movie data, RTT latency, packet loss %, dropped frames, ICE candidate pair, and session data budget progress/alerts.
  - Never fabricates streaming statistics.
- **Smart Data-Saving Engine**:
  - Automatic P2P mesh for 2 participants, LiveKit SFU switch for 3+ participants (when `LIVEKIT_URL` is configured).
  - Adaptive bitrate throttling when packet loss > 4% or RTT > 240 ms, recovering gradually when stable.
  - Prioritizes 24–30 FPS cinematic motion.
  - Configurable session data budget with 80% / 95% approaching alerts.
- **Personal Movie Library**:
  - Add authorized video URLs or upload local media files (`.mp4`, `.webm`, `.mkv`, `.mov`).
  - Automatic FFprobe metadata inspection & FFmpeg poster extraction when FFmpeg is installed.
  - Pure-Python `.SRT → .VTT` subtitle conversion (works with or without FFmpeg).
  - Continue watching, watch history, favourites, playlists, search, and filters.
  - Seeded with authorized Creative Commons Blender Foundation open films and test reels.

---

## Quick Start (Zero-Dependency Local Dev)

PostgreSQL, Redis, LiveKit, and FFmpeg are optional during local development — the backend automatically falls back to SQLite and an in-memory presence store while reporting exact active drivers at `/api/health`.

### 1. Backend (FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** (or your LAN IP `http://<mac-ip>:5173` from a second device on the same Wi-Fi — note that `getDisplayMedia` screen sharing on remote LAN hosts requires HTTPS or `localhost`).

### Optional MacBook Air M1 Tools

```bash
brew install ffmpeg   # enables ffprobe metadata, poster thumbnails, & VideoToolbox transcoding
```

---

## Full Production Stack (Docker Compose)

Spins up **PostgreSQL 16**, **Redis 7**, **LiveKit SFU**, **coturn STUN/TURN**, **FastAPI backend (with FFmpeg)**, and **Nginx-served React frontend**:

```bash
cp .env.example .env
# Edit .env with strong SECRET_KEY, LIVEKIT_API_SECRET, POSTGRES_PASSWORD, and TURN credentials
docker compose up --build -d
```

- Web UI: `http://localhost:8080`
- Backend API / OpenAPI docs: `http://localhost:8000/docs`
- LiveKit SFU: `ws://localhost:7880`
- STUN/TURN: `turn:localhost:3478`

---

## Testing

```bash
# Backend API, SRT->VTT, and WebSocket signaling tests
cd backend && .venv/bin/pytest -v

# Frontend TypeScript check & production build
cd frontend && npm run typecheck && npm run build
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/TESTING_AND_BENCHMARKS.md](docs/TESTING_AND_BENCHMARKS.md) for architecture details and two-device test instructions.

---

## Security & Authorized Media Policy

- AFTERDARK **never** decrypts, circumvents, or bypasses DRM protection.
- Always configure strong secrets in `.env` before exposing rooms outside your local network.
- Use HTTPS/WSS in production (required by browsers for `getDisplayMedia` and `getUserMedia` on non-localhost origins).
