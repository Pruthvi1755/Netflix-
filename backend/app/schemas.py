import datetime as dt
from typing import List, Optional
from pydantic import BaseModel, Field


class SubtitleOut(BaseModel):
    id: str
    movie_id: str
    label: str
    language: str
    url: str
    is_default: bool

    model_config = {"from_attributes": True}


class MovieBase(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    tagline: str = ""
    description: str = ""
    year: int = Field(default=2024, ge=1888, le=2100)
    duration_seconds: int = Field(default=0, ge=0)
    genres: str = ""
    rating: float = Field(default=0.0, ge=0.0, le=10.0)
    maturity: str = "PG-13"
    language: str = "English"
    director: str = ""
    cast: str = ""
    source_type: str = "url"
    video_url: str = ""
    poster_url: str = ""
    backdrop_url: str = ""
    license_note: str = "User authorized media"
    resolution_label: str = "1080p"
    is_featured: bool = False


class MovieCreate(MovieBase):
    pass


class MovieUpdate(BaseModel):
    title: Optional[str] = None
    tagline: Optional[str] = None
    description: Optional[str] = None
    year: Optional[int] = None
    duration_seconds: Optional[int] = None
    genres: Optional[str] = None
    rating: Optional[float] = None
    maturity: Optional[str] = None
    language: Optional[str] = None
    director: Optional[str] = None
    cast: Optional[str] = None
    video_url: Optional[str] = None
    poster_url: Optional[str] = None
    backdrop_url: Optional[str] = None
    is_featured: Optional[bool] = None
    is_favourite: Optional[bool] = None
    license_note: Optional[str] = None
    resolution_label: Optional[str] = None


class MovieOut(MovieBase):
    id: str
    video_codec: str = ""
    audio_codec: str = ""
    file_size_bytes: int = 0
    is_favourite: bool = False
    is_seeded: bool = False
    watch_position_seconds: float = 0.0
    completed: bool = False
    last_watched_at: Optional[dt.datetime] = None
    created_at: dt.datetime
    subtitles: List[SubtitleOut] = []

    model_config = {"from_attributes": True}


class ProgressUpdate(BaseModel):
    position_seconds: float = Field(ge=0)
    duration_seconds: float = Field(default=0, ge=0)
    watched_delta_seconds: float = Field(default=0, ge=0)
    room_code: Optional[str] = None


class WatchHistoryOut(BaseModel):
    id: str
    movie_id: str
    movie_title: str = ""
    poster_url: str = ""
    position_seconds: float
    duration_seconds: float
    watched_seconds: float
    room_code: Optional[str] = None
    watched_at: dt.datetime


class PlaylistCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""


class PlaylistOut(BaseModel):
    id: str
    name: str
    description: str
    created_at: dt.datetime
    movie_ids: List[str] = []


class RoomCreate(BaseModel):
    name: str = Field(default="Midnight Screening", min_length=1, max_length=120)
    host_name: str = Field(default="Host", min_length=1, max_length=80)
    movie_id: Optional[str] = None
    preset_id: str = "cinema_eco"
    host_only_controls: bool = True
    max_participants: int = Field(default=12, ge=2, le=50)
    transport_mode: str = "auto"


class RoomUpdate(BaseModel):
    is_locked: Optional[bool] = None
    host_only_controls: Optional[bool] = None
    preset_id: Optional[str] = None
    movie_id: Optional[str] = None
    transport_mode: Optional[str] = None
    name: Optional[str] = None


class RoomOut(BaseModel):
    code: str
    name: str
    host_id: str
    host_name: str
    movie_id: Optional[str] = None
    preset_id: str
    is_locked: bool
    host_only_controls: bool
    max_participants: int
    transport_mode: str
    media_mode: str
    is_playing: bool
    playback_position: float
    playback_rate: float
    participant_count: int = 0
    created_at: dt.datetime

    model_config = {"from_attributes": True}


class RoomMessageOut(BaseModel):
    id: str
    room_code: str
    sender_id: str
    sender_name: str
    kind: str
    content: str
    created_at: dt.datetime

    model_config = {"from_attributes": True}


class LiveKitTokenRequest(BaseModel):
    participant_id: str = Field(min_length=1, max_length=64)
    participant_name: str = Field(min_length=1, max_length=80)
    can_publish: bool = True


class SubtitleAddUrl(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    language: str = "en"
    url: str = Field(min_length=1)
    is_default: bool = False
