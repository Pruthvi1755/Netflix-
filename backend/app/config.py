from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR.parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    afterdark_env: str = "development"
    secret_key: str = "afterdark-dev-secret-change-in-production-0f91a2"
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5180,http://127.0.0.1:5180,http://localhost:4173,http://localhost:8080"
    )

    database_url: str = f"sqlite:///{BASE_DIR / 'data' / 'afterdark.db'}"
    redis_url: str = ""

    livekit_url: str = ""
    livekit_public_url: str = ""
    livekit_api_key: str = ""
    livekit_api_secret: str = ""

    stun_urls: str = "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302"
    turn_url: str = ""
    turn_username: str = ""
    turn_credential: str = ""

    media_dir: str = str(BASE_DIR / "data" / "media")
    poster_dir: str = str(BASE_DIR / "data" / "posters")
    subtitle_dir: str = str(BASE_DIR / "data" / "subtitles")
    max_upload_mb: int = 512
    ffmpeg_hwaccel: str = "videotoolbox"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def stun_url_list(self) -> List[str]:
        return [s.strip() for s in self.stun_urls.split(",") if s.strip()]

    @property
    def ice_servers(self) -> list[dict]:
        servers: list[dict] = []
        if self.stun_url_list:
            servers.append({"urls": self.stun_url_list})
        if self.turn_url:
            entry: dict = {"urls": [u.strip() for u in self.turn_url.split(",") if u.strip()]}
            if self.turn_username:
                entry["username"] = self.turn_username
            if self.turn_credential:
                entry["credential"] = self.turn_credential
            servers.append(entry)
        return servers

    @property
    def livekit_configured(self) -> bool:
        return bool(self.livekit_public_url or self.livekit_url) and bool(
            self.livekit_api_key and self.livekit_api_secret
        )

    def ensure_dirs(self) -> None:
        for p in (self.media_dir, self.poster_dir, self.subtitle_dir, str(BASE_DIR / "data")):
            Path(p).mkdir(parents=True, exist_ok=True)


settings = Settings()
settings.ensure_dirs()

STREAM_PRESETS = [
    {
        "id": "data_saver",
        "name": "Data Saver",
        "height": 480,
        "width": 854,
        "video_bitrate_kbps": 436,
        "audio_bitrate_kbps": 64,
        "total_bitrate_mbps": 0.5,
        "target_fps": 24,
        "max_fps": 30,
        "estimated_mb_per_hour": 225,
        "estimated_label": "225 MB/hr",
        "description": "Mobile hotspots & tight data budgets",
    },
    {
        "id": "balanced",
        "name": "Balanced",
        "height": 720,
        "width": 1280,
        "video_bitrate_kbps": 704,
        "audio_bitrate_kbps": 96,
        "total_bitrate_mbps": 0.8,
        "target_fps": 24,
        "max_fps": 30,
        "estimated_mb_per_hour": 360,
        "estimated_label": "360 MB/hr",
        "description": "Sharp 720p tuned for M1 efficiency",
    },
    {
        "id": "cinema_eco",
        "name": "Cinema Eco",
        "height": 1080,
        "width": 1920,
        "video_bitrate_kbps": 1104,
        "audio_bitrate_kbps": 96,
        "total_bitrate_mbps": 1.2,
        "target_fps": 24,
        "max_fps": 30,
        "estimated_mb_per_hour": 540,
        "estimated_label": "540 MB/hr",
        "description": "Full HD cinema with AV1/VP9 efficiency",
    },
    {
        "id": "cinema_hd",
        "name": "Cinema HD",
        "height": 1080,
        "width": 1920,
        "video_bitrate_kbps": 2372,
        "audio_bitrate_kbps": 128,
        "total_bitrate_mbps": 2.5,
        "target_fps": 24,
        "max_fps": 30,
        "estimated_mb_per_hour": 1152,
        "estimated_label": "1.13 GB/hr",
        "description": "Rich film grain & smooth motion",
    },
    {
        "id": "cinema_ultra",
        "name": "Cinema Ultra",
        "height": 1080,
        "width": 1920,
        "video_bitrate_kbps": 4840,
        "audio_bitrate_kbps": 160,
        "total_bitrate_mbps": 5.0,
        "target_fps": 30,
        "max_fps": 30,
        "estimated_mb_per_hour": 2304,
        "estimated_label": "2.25 GB/hr",
        "description": "High-bitrate reference watch party",
    },
]
