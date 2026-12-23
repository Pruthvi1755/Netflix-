import datetime as dt
import logging
import secrets
import string
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List, Optional

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .config import STREAM_PRESETS, settings
from .database import Base, SessionLocal, db_driver_name, engine, get_db
from .livekit_tokens import create_livekit_token
from .media import extract_thumbnail, ffmpeg_status, probe_media_file, srt_to_vtt
from .models import Movie, Playlist, PlaylistItem, Room, RoomMessage, SubtitleTrack, WatchHistory
from .redis_store import session_store
from .schemas import (
    LiveKitTokenRequest,
    MovieCreate,
    MovieOut,
    MovieUpdate,
    PlaylistCreate,
    PlaylistOut,
    ProgressUpdate,
    RoomCreate,
    RoomMessageOut,
    RoomOut,
    RoomUpdate,
    SubtitleAddUrl,
    SubtitleOut,
    WatchHistoryOut,
)
from .seed import seed_database
from .signaling import hub

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("afterdark")

ALLOWED_VIDEO_EXTS = {".mp4", ".webm", ".mkv", ".mov", ".m4v", ".ogv"}
ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".svg"}
ALLOWED_SUB_EXTS = {".vtt", ".srt"}
ROOM_CODE_ALPHABET = string.ascii_uppercase + string.digits


def _generate_room_code(db: Session) -> str:
    for _ in range(25):
        code = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(6))
        if not db.query(Room).filter(Room.code == code).first():
            return code
    return uuid.uuid4().hex[:8].upper()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.ensure_dirs()
    Base.metadata.create_all(bind=engine)
    session_store.connect()
    with SessionLocal() as db:
        seed_database(db)
    logger.info(
        "AFTERDARK backend ready (db=%s, session_store=%s, livekit=%s)",
        db_driver_name(),
        session_store.mode,
        settings.livekit_configured,
    )
    yield


app = FastAPI(
    title="AFTERDARK Private Cinema API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    return response


# Serve user-uploaded media, posters, and converted subtitles
app.mount("/media/files", StaticFiles(directory=settings.media_dir), name="media_files")
app.mount("/media/posters", StaticFiles(directory=settings.poster_dir), name="media_posters")
app.mount("/media/subtitles", StaticFiles(directory=settings.subtitle_dir), name="media_subtitles")


# ---------------------------------------------------------------------------
# Health, config, presets, ICE servers
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app": "AFTERDARK",
        "environment": settings.afterdark_env,
        "database": db_driver_name(),
        "session_store": session_store.mode,
        "livekit_configured": settings.livekit_configured,
        "turn_configured": bool(settings.turn_url),
        "ffmpeg": ffmpeg_status(),
    }


@app.get("/api/config")
def client_config():
    return {
        "presets": STREAM_PRESETS,
        "ice_servers": settings.ice_servers,
        "livekit_configured": settings.livekit_configured,
        "livekit_url": settings.livekit_public_url or settings.livekit_url if settings.livekit_configured else "",
        "turn_configured": bool(settings.turn_url),
        "max_upload_mb": settings.max_upload_mb,
        "codec_preference": ["av1", "vp9", "h264"],
        "audio_codec": "opus",
        "drm_policy": "Authorized media only. AFTERDARK does not bypass DRM protection.",
    }


# ---------------------------------------------------------------------------
# Library: Movies
# ---------------------------------------------------------------------------


@app.get("/api/movies", response_model=List[MovieOut])
def list_movies(
    q: Optional[str] = Query(default=None),
    genre: Optional[str] = Query(default=None),
    favourite: Optional[bool] = Query(default=None),
    continue_watching: Optional[bool] = Query(default=None),
    source_type: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Movie)
    if q:
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Movie.title.ilike(term),
                Movie.description.ilike(term),
                Movie.genres.ilike(term),
                Movie.director.ilike(term),
                Movie.cast.ilike(term),
            )
        )
    if genre and genre.lower() != "all":
        query = query.filter(Movie.genres.ilike(f"%{genre.strip()}%"))
    if favourite is True:
        query = query.filter(Movie.is_favourite.is_(True))
    if continue_watching is True:
        query = query.filter(Movie.watch_position_seconds > 5, Movie.completed.is_(False))
    if source_type and source_type != "all":
        query = query.filter(Movie.source_type == source_type)

    return query.order_by(Movie.is_featured.desc(), Movie.created_at.desc()).all()


@app.get("/api/movies/{movie_id}", response_model=MovieOut)
def get_movie(movie_id: str, db: Session = Depends(get_db)):
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    return movie


@app.post("/api/movies", response_model=MovieOut, status_code=201)
def create_movie(payload: MovieCreate, db: Session = Depends(get_db)):
    movie = Movie(**payload.model_dump())
    db.add(movie)
    db.commit()
    db.refresh(movie)
    return movie


@app.patch("/api/movies/{movie_id}", response_model=MovieOut)
def update_movie(movie_id: str, payload: MovieUpdate, db: Session = Depends(get_db)):
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(movie, field, value)
    db.commit()
    db.refresh(movie)
    return movie


@app.delete("/api/movies/{movie_id}", status_code=204)
def delete_movie(movie_id: str, db: Session = Depends(get_db)):
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    db.delete(movie)
    db.commit()
    return None


@app.post("/api/movies/upload", response_model=MovieOut, status_code=201)
async def upload_movie(
    file: UploadFile = File(...),
    title: str = Form(...),
    description: str = Form(""),
    genres: str = Form("Personal"),
    year: int = Form(2024),
    maturity: str = Form("NR"),
    license_note: str = Form("Authorized personal media"),
    db: Session = Depends(get_db),
):
    ext = Path(file.filename or "video.mp4").suffix.lower()
    if ext not in ALLOWED_VIDEO_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported video format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTS))}",
        )

    movie_id = uuid.uuid4().hex
    dest_name = f"{movie_id}{ext}"
    dest_path = Path(settings.media_dir) / dest_name

    max_bytes = settings.max_upload_mb * 1024 * 1024
    written = 0
    try:
        with dest_path.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                written += len(chunk)
                if written > max_bytes:
                    out.close()
                    dest_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds {settings.max_upload_mb} MB limit. Use direct local P2P streaming for huge files.",
                    )
                out.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}")

    # Probe with FFprobe if installed
    meta = probe_media_file(dest_path) or {}
    poster_url = "/posters/personal-default.svg"
    thumb_path = Path(settings.poster_dir) / f"{movie_id}.jpg"
    if extract_thumbnail(dest_path, thumb_path, at_seconds=min(8, max(1, meta.get("duration_seconds", 8) // 4))):
        poster_url = f"/media/posters/{movie_id}.jpg"

    movie = Movie(
        id=movie_id,
        title=title.strip()[:200],
        description=description.strip(),
        genres=genres.strip(),
        year=year,
        maturity=maturity,
        source_type="uploaded",
        video_url=f"/media/files/{dest_name}",
        poster_url=poster_url,
        backdrop_url=poster_url,
        license_note=license_note.strip()[:200],
        duration_seconds=meta.get("duration_seconds", 0),
        resolution_label=meta.get("resolution_label") or "Local",
        video_codec=meta.get("video_codec", ""),
        audio_codec=meta.get("audio_codec", ""),
        file_size_bytes=written,
    )
    db.add(movie)
    db.commit()
    db.refresh(movie)
    return movie


@app.post("/api/movies/{movie_id}/poster", response_model=MovieOut)
async def upload_poster(movie_id: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    ext = Path(file.filename or "poster.jpg").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported image format")
    filename = f"poster-{movie_id}{ext}"
    dest = Path(settings.poster_dir) / filename
    content = await file.read(8 * 1024 * 1024)
    dest.write_bytes(content)
    movie.poster_url = f"/media/posters/{filename}"
    if not movie.backdrop_url or movie.backdrop_url.endswith("personal-default.svg"):
        movie.backdrop_url = movie.poster_url
    db.commit()
    db.refresh(movie)
    return movie


@app.post("/api/movies/{movie_id}/subtitles", response_model=SubtitleOut, status_code=201)
async def upload_subtitle(
    movie_id: str,
    file: UploadFile = File(...),
    label: str = Form("English"),
    language: str = Form("en"),
    is_default: bool = Form(False),
    db: Session = Depends(get_db),
):
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    ext = Path(file.filename or "sub.vtt").suffix.lower()
    if ext not in ALLOWED_SUB_EXTS:
        raise HTTPException(status_code=400, detail="Only .vtt and .srt subtitles are supported")
    raw = (await file.read(5 * 1024 * 1024)).decode("utf-8", errors="replace")
    vtt_text = srt_to_vtt(raw) if ext == ".srt" else raw
    sub_id = uuid.uuid4().hex
    dest = Path(settings.subtitle_dir) / f"{sub_id}.vtt"
    dest.write_text(vtt_text, encoding="utf-8")

    track = SubtitleTrack(
        id=sub_id,
        movie_id=movie_id,
        label=label.strip()[:80],
        language=language.strip()[:16],
        url=f"/media/subtitles/{sub_id}.vtt",
        is_default=is_default,
    )
    db.add(track)
    db.commit()
    db.refresh(track)
    return track


@app.post("/api/movies/{movie_id}/subtitles/url", response_model=SubtitleOut, status_code=201)
def add_subtitle_url(movie_id: str, payload: SubtitleAddUrl, db: Session = Depends(get_db)):
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    track = SubtitleTrack(movie_id=movie_id, **payload.model_dump())
    db.add(track)
    db.commit()
    db.refresh(track)
    return track


@app.post("/api/movies/{movie_id}/progress", response_model=MovieOut)
def update_progress(movie_id: str, payload: ProgressUpdate, db: Session = Depends(get_db)):
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")

    now = dt.datetime.now(dt.timezone.utc)
    movie.watch_position_seconds = payload.position_seconds
    movie.last_watched_at = now
    if payload.duration_seconds > 0:
        movie.duration_seconds = movie.duration_seconds or int(round(payload.duration_seconds))
        movie.completed = payload.position_seconds / payload.duration_seconds >= 0.94

    if payload.watched_delta_seconds >= 2 or not db.query(WatchHistory).filter(
        WatchHistory.movie_id == movie_id
    ).first():
        db.add(
            WatchHistory(
                movie_id=movie_id,
                position_seconds=payload.position_seconds,
                duration_seconds=payload.duration_seconds or movie.duration_seconds,
                watched_seconds=payload.watched_delta_seconds,
                room_code=payload.room_code,
                watched_at=now,
            )
        )

    db.commit()
    db.refresh(movie)
    return movie


@app.get("/api/history", response_model=List[WatchHistoryOut])
def list_history(limit: int = Query(default=30, ge=1, le=100), db: Session = Depends(get_db)):
    rows = (
        db.query(WatchHistory, Movie)
        .join(Movie, WatchHistory.movie_id == Movie.id)
        .order_by(WatchHistory.watched_at.desc())
        .limit(limit)
        .all()
    )
    return [
        WatchHistoryOut(
            id=h.id,
            movie_id=h.movie_id,
            movie_title=m.title,
            poster_url=m.poster_url,
            position_seconds=h.position_seconds,
            duration_seconds=h.duration_seconds,
            watched_seconds=h.watched_seconds,
            room_code=h.room_code,
            watched_at=h.watched_at,
        )
        for h, m in rows
    ]


# ---------------------------------------------------------------------------
# Playlists
# ---------------------------------------------------------------------------


@app.get("/api/playlists", response_model=List[PlaylistOut])
def list_playlists(db: Session = Depends(get_db)):
    playlists = db.query(Playlist).order_by(Playlist.created_at.desc()).all()
    return [
        PlaylistOut(
            id=p.id,
            name=p.name,
            description=p.description,
            created_at=p.created_at,
            movie_ids=[item.movie_id for item in p.items],
        )
        for p in playlists
    ]


@app.post("/api/playlists", response_model=PlaylistOut, status_code=201)
def create_playlist(payload: PlaylistCreate, db: Session = Depends(get_db)):
    pl = Playlist(name=payload.name.strip(), description=payload.description.strip())
    db.add(pl)
    db.commit()
    db.refresh(pl)
    return PlaylistOut(
        id=pl.id, name=pl.name, description=pl.description, created_at=pl.created_at, movie_ids=[]
    )


@app.delete("/api/playlists/{playlist_id}", status_code=204)
def delete_playlist(playlist_id: str, db: Session = Depends(get_db)):
    pl = db.query(Playlist).filter(Playlist.id == playlist_id).first()
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    db.delete(pl)
    db.commit()
    return None


@app.post("/api/playlists/{playlist_id}/movies/{movie_id}", response_model=PlaylistOut)
def add_movie_to_playlist(playlist_id: str, movie_id: str, db: Session = Depends(get_db)):
    pl = db.query(Playlist).filter(Playlist.id == playlist_id).first()
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    if not db.query(Movie).filter(Movie.id == movie_id).first():
        raise HTTPException(status_code=404, detail="Movie not found")
    existing = (
        db.query(PlaylistItem)
        .filter(PlaylistItem.playlist_id == playlist_id, PlaylistItem.movie_id == movie_id)
        .first()
    )
    if not existing:
        pos = len(pl.items)
        db.add(PlaylistItem(playlist_id=playlist_id, movie_id=movie_id, position=pos))
        db.commit()
        db.refresh(pl)
    return PlaylistOut(
        id=pl.id,
        name=pl.name,
        description=pl.description,
        created_at=pl.created_at,
        movie_ids=[i.movie_id for i in pl.items],
    )


@app.delete("/api/playlists/{playlist_id}/movies/{movie_id}", response_model=PlaylistOut)
def remove_movie_from_playlist(playlist_id: str, movie_id: str, db: Session = Depends(get_db)):
    pl = db.query(Playlist).filter(Playlist.id == playlist_id).first()
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    db.query(PlaylistItem).filter(
        PlaylistItem.playlist_id == playlist_id, PlaylistItem.movie_id == movie_id
    ).delete()
    db.commit()
    db.refresh(pl)
    return PlaylistOut(
        id=pl.id,
        name=pl.name,
        description=pl.description,
        created_at=pl.created_at,
        movie_ids=[i.movie_id for i in pl.items],
    )


# ---------------------------------------------------------------------------
# Watch Party Rooms & LiveKit SFU Tokens
# ---------------------------------------------------------------------------


def _serialize_room(room: Room) -> RoomOut:
    return RoomOut(
        code=room.code,
        name=room.name,
        host_id=room.host_id,
        host_name=room.host_name,
        movie_id=room.movie_id,
        preset_id=room.preset_id,
        is_locked=room.is_locked,
        host_only_controls=room.host_only_controls,
        max_participants=room.max_participants,
        transport_mode=room.transport_mode,
        media_mode=room.media_mode,
        is_playing=room.is_playing,
        playback_position=room.playback_position,
        playback_rate=room.playback_rate,
        participant_count=hub.participant_count(room.code),
        created_at=room.created_at,
    )


@app.post("/api/rooms", response_model=RoomOut, status_code=201)
def create_room(payload: RoomCreate, db: Session = Depends(get_db)):
    code = _generate_room_code(db)
    host_id = uuid.uuid4().hex[:16]
    room = Room(
        code=code,
        name=payload.name.strip(),
        host_id=host_id,
        host_name=payload.host_name.strip(),
        movie_id=payload.movie_id,
        preset_id=payload.preset_id,
        host_only_controls=payload.host_only_controls,
        max_participants=payload.max_participants,
        transport_mode=payload.transport_mode if payload.transport_mode in ("auto", "p2p", "sfu") else "auto",
        media_mode="url" if payload.movie_id else "idle",
    )
    db.add(room)
    db.commit()
    db.refresh(room)
    return _serialize_room(room)


@app.get("/api/rooms", response_model=List[RoomOut])
def list_active_rooms(db: Session = Depends(get_db)):
    rooms = db.query(Room).order_by(Room.updated_at.desc()).limit(20).all()
    return [_serialize_room(r) for r in rooms]


@app.get("/api/rooms/{room_code}", response_model=RoomOut)
def get_room(room_code: str, db: Session = Depends(get_db)):
    code = room_code.strip().upper()
    room = db.query(Room).filter(Room.code == code).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    return _serialize_room(room)


@app.patch("/api/rooms/{room_code}", response_model=RoomOut)
def update_room(room_code: str, payload: RoomUpdate, db: Session = Depends(get_db)):
    code = room_code.strip().upper()
    room = db.query(Room).filter(Room.code == code).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(room, field, value)
    db.commit()
    db.refresh(room)
    return _serialize_room(room)


@app.get("/api/rooms/{room_code}/messages", response_model=List[RoomMessageOut])
def get_room_messages(room_code: str, limit: int = Query(default=50, ge=1, le=200), db: Session = Depends(get_db)):
    code = room_code.strip().upper()
    msgs = (
        db.query(RoomMessage)
        .filter(RoomMessage.room_code == code)
        .order_by(RoomMessage.created_at.desc())
        .limit(limit)
        .all()
    )
    return list(reversed(msgs))


@app.post("/api/rooms/{room_code}/livekit-token")
def issue_livekit_token(
    room_code: str, payload: LiveKitTokenRequest, db: Session = Depends(get_db)
):
    code = room_code.strip().upper()
    room = db.query(Room).filter(Room.code == code).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    if room.is_locked:
        raise HTTPException(status_code=403, detail="Room is locked by host")
    try:
        return create_livekit_token(
            room_code=code,
            participant_id=payload.participant_id,
            participant_name=payload.participant_name,
            can_publish=payload.can_publish,
        )
    except ValueError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# WebSocket Signaling Endpoint
# ---------------------------------------------------------------------------


@app.websocket("/ws/rooms/{room_code}")
async def room_websocket(
    websocket: WebSocket,
    room_code: str,
    participant_id: str = Query(...),
    name: str = Query(default="Guest"),
):
    code = room_code.strip().upper()
    await websocket.accept()

    with SessionLocal() as db:
        room = db.query(Room).filter(Room.code == code).first()
        if not room:
            await websocket.send_json({"type": "error", "message": "Room not found"})
            await websocket.close(code=4004)
            return
        if room.is_locked and participant_id != room.host_id:
            await websocket.send_json({"type": "error", "message": "Room is locked by host"})
            await websocket.close(code=4003)
            return
        if hub.participant_count(code) >= room.max_participants:
            await websocket.send_json({"type": "error", "message": "Room is full"})
            await websocket.close(code=4005)
            return

    sender = await hub.join(code, participant_id[:64], name.strip() or "Guest", websocket, room)
    try:
        while True:
            data = await websocket.receive_json()
            if isinstance(data, dict):
                await hub.handle_message(code, sender, data)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("WS error in room %s for %s: %s", code, participant_id, exc)
    finally:
        await hub.leave(code, sender.participant_id)


# ---------------------------------------------------------------------------
# Serve built frontend SPA in single-container production if dist exists
# ---------------------------------------------------------------------------

FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="spa_assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    def serve_spa(full_path: str):
        if full_path.startswith(("api/", "ws/", "media/")):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = (FRONTEND_DIST / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(FRONTEND_DIST.resolve())):
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
