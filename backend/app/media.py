import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Optional
from .config import settings


def ffmpeg_status() -> dict:
    ffmpeg_path = shutil.which("ffmpeg")
    ffprobe_path = shutil.which("ffprobe")
    version_line = ""
    hwaccels: list[str] = []
    if ffmpeg_path:
        try:
            proc = subprocess.run(
                [ffmpeg_path, "-version"],
                capture_output=True,
                text=True,
                timeout=4,
                check=False,
            )
            version_line = proc.stdout.splitlines()[0] if proc.stdout else ""
            hw = subprocess.run(
                [ffmpeg_path, "-hwaccels"],
                capture_output=True,
                text=True,
                timeout=4,
                check=False,
            )
            hwaccels = [
                line.strip()
                for line in hw.stdout.splitlines()[1:]
                if line.strip()
            ]
        except Exception:
            pass
    return {
        "ffmpeg_available": bool(ffmpeg_path),
        "ffprobe_available": bool(ffprobe_path),
        "version": version_line,
        "hwaccels": hwaccels,
        "preferred_hwaccel": settings.ffmpeg_hwaccel,
        "install_hint": (
            ""
            if ffmpeg_path
            else "Install FFmpeg (e.g. `brew install ffmpeg` on macOS) or run via Docker for server-side probing, thumbnails, and transcoding."
        ),
    }


def srt_to_vtt(srt_text: str) -> str:
    """Pure-Python SRT -> WebVTT converter (works with or without FFmpeg)."""
    normalized = srt_text.replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff")
    if normalized.strip().startswith("WEBVTT"):
        return normalized
    # Replace SRT millisecond comma timestamps with VTT dot timestamps
    converted = re.sub(
        r"(\d{2}:\d{2}:\d{2}),(\d{3})(\s*-->\s*\d{2}:\d{2}:\d{2}),(\d{3})",
        r"\1.\2\3.\4",
        normalized,
    )
    return "WEBVTT\n\n" + converted.strip() + "\n"


def probe_media_file(file_path: Path) -> Optional[dict]:
    """Run ffprobe to inspect duration, resolution, and video/audio codecs."""
    ffprobe_path = shutil.which("ffprobe")
    if not ffprobe_path or not file_path.exists():
        return None
    try:
        proc = subprocess.run(
            [
                ffprobe_path,
                "-v",
                "error",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                str(file_path),
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if proc.returncode != 0:
            return None
        data = json.loads(proc.stdout)
        streams = data.get("streams", [])
        fmt = data.get("format", {})
        video = next((s for s in streams if s.get("codec_type") == "video"), None)
        audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
        duration = float(fmt.get("duration") or 0.0)
        width = int(video.get("width") or 0) if video else 0
        height = int(video.get("height") or 0) if video else 0
        return {
            "duration_seconds": int(round(duration)),
            "width": width,
            "height": height,
            "resolution_label": f"{height}p" if height else "",
            "video_codec": (video or {}).get("codec_name", ""),
            "audio_codec": (audio or {}).get("codec_name", ""),
            "file_size_bytes": int(fmt.get("size") or file_path.stat().st_size),
        }
    except Exception:
        return None


def extract_thumbnail(video_path: Path, output_jpg: Path, at_seconds: int = 8) -> bool:
    """Extract a JPEG poster thumbnail using FFmpeg if available."""
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path or not video_path.exists():
        return False
    output_jpg.parent.mkdir(parents=True, exist_ok=True)
    try:
        proc = subprocess.run(
            [
                ffmpeg_path,
                "-y",
                "-ss",
                str(at_seconds),
                "-i",
                str(video_path),
                "-frames:v",
                "1",
                "-vf",
                "scale='min(960,iw)':-2",
                "-q:v",
                "3",
                str(output_jpg),
            ],
            capture_output=True,
            timeout=15,
            check=False,
        )
        return proc.returncode == 0 and output_jpg.exists()
    except Exception:
        return False


def build_transcode_command(
    input_path: Path,
    output_path: Path,
    height: int = 1080,
    video_kbps: int = 1104,
    audio_kbps: int = 96,
    codec: str = "h264",
) -> list[str]:
    """
    Build an Apple Silicon M1 VideoToolbox-friendly FFmpeg transcode command
    for low-data, high-quality WebRTC/browser playback.
    """
    if codec == "av1":
        vcodec = ["-c:v", "libsvtav1", "-preset", "8", "-crf", "32", "-g", "48"]
    elif codec == "vp9":
        vcodec = ["-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "6", "-row-mt", "1"]
    elif settings.ffmpeg_hwaccel == "videotoolbox":
        vcodec = ["-c:v", "h264_videotoolbox", "-allow_sw", "1", "-profile:v", "high"]
    else:
        vcodec = ["-c:v", "libx264", "-preset", "veryfast", "-tune", "film", "-profile:v", "high"]

    return [
        "ffmpeg",
        "-y",
        "-i",
        str(input_path),
        "-vf",
        f"scale=-2:'min({height},ih)'",
        "-r",
        "24",
        *vcodec,
        "-b:v",
        f"{video_kbps}k",
        "-maxrate",
        f"{int(video_kbps * 1.2)}k",
        "-bufsize",
        f"{video_kbps * 2}k",
        "-c:a",
        "libopus" if codec in ("av1", "vp9") else "aac",
        "-b:a",
        f"{audio_kbps}k",
        "-movflags",
        "+faststart",
        str(output_path),
    ]
