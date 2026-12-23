# Testing & Benchmarks

## Automated Verification Run

Run locally:

```bash
cd backend && .venv/bin/pytest -v
cd frontend && npm run typecheck && npm run build
```

Verified locally:
- REST API health, config, and all 5 streaming preset targets
- Library CRUD, search, favourites, continue watching, watch history, playlists
- Pure-Python `.SRT → .VTT` subtitle conversion
- Multi-client WebSocket room lifecycle: room snapshot, join/leave, playback sync broadcast, real-time chat, WebRTC SDP offer relay, and automatic P2P → SFU topology switch at 3 participants
- Frontend TypeScript strict check (`tsc --noEmit`) and production Vite build

## Two-Device Streaming Test Procedure

> **Honest status:** This workspace runs on a single Mac (`arm64`, 8 GB RAM). Live cross-device streaming between **two separate physical devices** must be executed on your own LAN/WAN pair (e.g., MacBook Air M1 + phone or second laptop) and recorded below — no synthetic numbers are pre-filled.

1. Start the backend and frontend on Host Device A (`MacBook Air M1`):
   - `uvicorn app.main:app --host 0.0.0.0 --port 8000`
   - `npm run dev`
2. For screen sharing / mic capture on a non-localhost LAN URL from Device B, place a local HTTPS reverse proxy (e.g., Caddy or `mkcert`) in front of Vite/Nginx, or deploy via Docker Compose behind TLS.
3. Create a Watch Party room on Device A and copy the room code / invite link.
4. Open the link on Device B (separate device / network if testing TURN via `coturn`).
5. Share a screen or local video file (`1080p` open movie such as *Tears of Steel*) and open the **Stats** panel on both devices.
6. Switch through each preset (`Data Saver` → `Cinema Ultra`), wait ~15 seconds per preset for bitrate stabilization, and record actual `getStats()` readings:

| Preset | Target Bitrate | Measured Resolution | Measured FPS | Negotiated Video Codec | Measured Bitrate | RTT (ms) | Packet Loss (%) | Dropped Frames | Est. MB/hr (live) |
|---|---|---|---|---|---|---|---|---|---|
| Data Saver | 0.5 Mbps | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| Balanced | 0.8 Mbps | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| Cinema Eco | 1.2 Mbps | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| Cinema HD | 2.5 Mbps | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| Cinema Ultra | 5.0 Mbps | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |

### Notes to Capture During Physical Testing
- Device A CPU / thermal state & browser (Chrome vs Safari vs Firefox)
- Device B network type (5 GHz Wi-Fi / 4G hotspot / fiber)
- Whether ICE candidate pair used `host` (LAN), `srflx` (STUN), or `relay` (TURN)
- Whether system/tab audio captured cleanly on macOS screen share
