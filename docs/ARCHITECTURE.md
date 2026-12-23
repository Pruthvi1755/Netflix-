# AFTERDARK Architecture

## Overview

```
Browser A (Host) ──┐                                  ┌── Browser B (Viewer)
                   │  WebSocket Signaling + Sync      │
                   └────────► FastAPI Backend ◄───────┘
                                  │   │
                  ┌───────────────┘   └───────────────┐
                  ▼                                   ▼
        PostgreSQL / SQLite                   Redis / Memory
     (Library, Rooms, Chat,                (Presence, Live Sync)
      History, Playlists)

Media Plane:
  - 2 participants: Direct WebRTC P2P (STUN/TURN via coturn)
  - 3+ participants: LiveKit SFU (token issued by POST /api/rooms/{code}/livekit-token)
  - Codec priority: AV1 → VP9 → H.264 (hardware VideoToolbox on M1) + Opus audio
```

## MacBook Air M1 (8 GB RAM) Optimizations

1. **Zero-copy local streaming**: Local movie files in watch parties use `URL.createObjectURL` + `video.captureStream()`, avoiding loading multi-GB files into JS heap or uploading them to disk.
2. **Hardware codec friendly**: H.264 VideoToolbox fallback in `backend/app/media.py` and browser WebRTC hardware encoding when AV1/VP9 software encode would heat up an M1 fanless chassis.
3. **24–30 FPS cinema pacing**: `RTCRtpSender.setParameters()` caps `maxFramerate` to `24` (or `30` in Cinema Ultra) instead of wasteful 60 FPS desktop capture for films.
4. **Adaptive bitrate backoff**: Monitors `getStats()` every 1000 ms. When packet loss exceeds 4% or RTT exceeds 240 ms, `maxBitrate` scales down to preserve playback smoothness; when network stabilizes (< 1% loss, < 130 ms RTT), it ramps smoothly back to the preset target.
5. **Lightweight Redis config**: Docker Compose caps Redis memory at `128mb` with `allkeys-lru`.

## Telemetry Integrity

`frontend/src/lib/webrtc.ts` exposes `WebRTCStatsMonitor`, which reads live stats directly from `RTCPeerConnection.getStats()`:
- `outbound-rtp` / `inbound-rtp`: bytes sent/received, frameWidth, frameHeight, framesPerSecond, framesDropped, packetsLost, codecId, qualityLimitationReason
- `candidate-pair`: currentRoundTripTime (RTT), availableOutgoingBitrate, local/remote candidate types
- `codec`: negotiated MIME types (AV1 / VP9 / H264 / Opus)

All unavailable measured values remain `null` and render as `—`. Estimated MB/hour and remaining movie consumption are explicitly labeled as either `from live rate` or `from <Preset> target`.
