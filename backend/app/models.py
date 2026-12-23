import datetime as dt
import uuid
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from .database import Base


def _utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _uuid() -> str:
    return uuid.uuid4().hex


class Movie(Base):
    __tablename__ = "movies"

    id = Column(String(64), primary_key=True, default=_uuid)
    title = Column(String(200), nullable=False, index=True)
    tagline = Column(String(280), default="")
    description = Column(Text, default="")
    year = Column(Integer, default=2024)
    duration_seconds = Column(Integer, default=0)
    genres = Column(String(255), default="")  # comma-separated
    rating = Column(Float, default=0.0)
    maturity = Column(String(20), default="PG-13")
    language = Column(String(40), default="English")
    director = Column(String(120), default="")
    cast = Column(String(300), default="")
    source_type = Column(String(24), default="url")  # url | local | uploaded
    video_url = Column(Text, default="")
    poster_url = Column(Text, default="")
    backdrop_url = Column(Text, default="")
    license_note = Column(String(200), default="User authorized media")
    resolution_label = Column(String(24), default="1080p")
    video_codec = Column(String(40), default="")
    audio_codec = Column(String(40), default="")
    file_size_bytes = Column(Integer, default=0)
    is_featured = Column(Boolean, default=False)
    is_favourite = Column(Boolean, default=False)
    is_seeded = Column(Boolean, default=False)
    watch_position_seconds = Column(Float, default=0.0)
    completed = Column(Boolean, default=False)
    last_watched_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utcnow)

    subtitles = relationship(
        "SubtitleTrack", back_populates="movie", cascade="all, delete-orphan"
    )
    playlist_items = relationship(
        "PlaylistItem", back_populates="movie", cascade="all, delete-orphan"
    )


class SubtitleTrack(Base):
    __tablename__ = "subtitle_tracks"

    id = Column(String(64), primary_key=True, default=_uuid)
    movie_id = Column(String(64), ForeignKey("movies.id", ondelete="CASCADE"), nullable=False)
    label = Column(String(80), nullable=False)
    language = Column(String(16), default="en")
    url = Column(Text, nullable=False)
    is_default = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=_utcnow)

    movie = relationship("Movie", back_populates="subtitles")


class Playlist(Base):
    __tablename__ = "playlists"

    id = Column(String(64), primary_key=True, default=_uuid)
    name = Column(String(120), nullable=False)
    description = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=_utcnow)

    items = relationship(
        "PlaylistItem",
        back_populates="playlist",
        cascade="all, delete-orphan",
        order_by="PlaylistItem.position",
    )


class PlaylistItem(Base):
    __tablename__ = "playlist_items"
    __table_args__ = (UniqueConstraint("playlist_id", "movie_id", name="uq_playlist_movie"),)

    id = Column(String(64), primary_key=True, default=_uuid)
    playlist_id = Column(String(64), ForeignKey("playlists.id", ondelete="CASCADE"), nullable=False)
    movie_id = Column(String(64), ForeignKey("movies.id", ondelete="CASCADE"), nullable=False)
    position = Column(Integer, default=0)
    added_at = Column(DateTime(timezone=True), default=_utcnow)

    playlist = relationship("Playlist", back_populates="items")
    movie = relationship("Movie", back_populates="playlist_items")


class WatchHistory(Base):
    __tablename__ = "watch_history"

    id = Column(String(64), primary_key=True, default=_uuid)
    movie_id = Column(String(64), ForeignKey("movies.id", ondelete="CASCADE"), nullable=False)
    position_seconds = Column(Float, default=0.0)
    duration_seconds = Column(Float, default=0.0)
    watched_seconds = Column(Float, default=0.0)
    room_code = Column(String(16), nullable=True)
    watched_at = Column(DateTime(timezone=True), default=_utcnow)


class Room(Base):
    __tablename__ = "rooms"

    code = Column(String(16), primary_key=True)
    name = Column(String(120), nullable=False)
    host_id = Column(String(64), nullable=False)
    host_name = Column(String(80), nullable=False)
    movie_id = Column(String(64), ForeignKey("movies.id", ondelete="SET NULL"), nullable=True)
    preset_id = Column(String(32), default="cinema_eco")
    is_locked = Column(Boolean, default=False)
    host_only_controls = Column(Boolean, default=True)
    max_participants = Column(Integer, default=12)
    transport_mode = Column(String(16), default="auto")  # auto | p2p | sfu
    media_mode = Column(String(24), default="idle")  # idle | url | local | screen
    is_playing = Column(Boolean, default=False)
    playback_position = Column(Float, default=0.0)
    playback_rate = Column(Float, default=1.0)
    created_at = Column(DateTime(timezone=True), default=_utcnow)
    updated_at = Column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class RoomMessage(Base):
    __tablename__ = "room_messages"

    id = Column(String(64), primary_key=True, default=_uuid)
    room_code = Column(String(16), ForeignKey("rooms.code", ondelete="CASCADE"), nullable=False)
    sender_id = Column(String(64), nullable=False)
    sender_name = Column(String(80), nullable=False)
    kind = Column(String(16), default="chat")  # chat | system
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utcnow)
