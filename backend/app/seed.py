from sqlalchemy.orm import Session
from .models import Movie, Playlist, PlaylistItem, SubtitleTrack

SEED_MOVIES = [
    {
        "id": "seed-tears-of-steel",
        "title": "Tears of Steel",
        "tagline": "In a shattered Amsterdam, memory is the last weapon against steel.",
        "description": (
            "A group of warriors and scientists gather at the Oude Kerk in Amsterdam to stage a crucial "
            "event from the past, hoping to rescue the world from destructive robots. An open-source "
            "sci-fi short film by the Blender Foundation."
        ),
        "year": 2012,
        "duration_seconds": 734,
        "genres": "Sci-Fi, Action, Cyberpunk",
        "rating": 8.2,
        "maturity": "PG-13",
        "language": "English",
        "director": "Ian Hubert",
        "cast": "Derek de Lint, Sergio Hasselbaink, Rogier Schippers",
        "source_type": "url",
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
        "poster_url": "/posters/tears-of-steel.svg",
        "backdrop_url": "/posters/backdrop-tears-of-steel.svg",
        "license_note": "CC BY 3.0 — Blender Foundation",
        "resolution_label": "1080p",
        "video_codec": "h264",
        "audio_codec": "aac",
        "is_featured": True,
        "is_favourite": True,
    },
    {
        "id": "seed-sintel",
        "title": "Sintel",
        "tagline": "A lone wanderer crosses frozen peaks to find what was stolen.",
        "description": (
            "A lonely young woman named Sintel helps and befriends a young dragon she calls Scales. "
            "When he is kidnapped by an adult dragon, Sintel begins a perilous quest across harsh lands."
        ),
        "year": 2010,
        "duration_seconds": 888,
        "genres": "Fantasy, Adventure, Drama",
        "rating": 8.6,
        "maturity": "PG-13",
        "language": "English",
        "director": "Colin Levy",
        "cast": "Halina Reijn, Thom Hoffman",
        "source_type": "url",
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4",
        "poster_url": "/posters/sintel.svg",
        "backdrop_url": "/posters/backdrop-sintel.svg",
        "license_note": "CC BY 3.0 — Blender Foundation",
        "resolution_label": "1080p",
        "video_codec": "h264",
        "audio_codec": "aac",
        "is_featured": True,
        "is_favourite": True,
    },
    {
        "id": "seed-big-buck-bunny",
        "title": "Big Buck Bunny",
        "tagline": "Never disturb the quiet peace of a gentle giant.",
        "description": (
            "A giant rabbit with a heart bigger than himself wakes to a sunny morning only to have his "
            "woodland peace shattered by three mischievous rodents. Creative Commons animated classic."
        ),
        "year": 2008,
        "duration_seconds": 596,
        "genres": "Animation, Comedy, Short",
        "rating": 7.9,
        "maturity": "G",
        "language": "English",
        "director": "Sacha Goedegebure",
        "cast": "Jan Morgenstern (Score)",
        "source_type": "url",
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
        "poster_url": "/posters/big-buck-bunny.svg",
        "backdrop_url": "/posters/backdrop-big-buck-bunny.svg",
        "license_note": "CC BY 3.0 — Blender Foundation",
        "resolution_label": "1080p",
        "video_codec": "h264",
        "audio_codec": "aac",
        "is_featured": False,
        "is_favourite": False,
    },
    {
        "id": "seed-elephants-dream",
        "title": "Elephants Dream",
        "tagline": "The machine knows every secret inside your mind.",
        "description": (
            "Two strange characters explore a capricious and seemingly infinite industrial machine. "
            "The world's first open movie, created entirely with free open-source software."
        ),
        "year": 2006,
        "duration_seconds": 654,
        "genres": "Sci-Fi, Surreal, Mystery",
        "rating": 7.4,
        "maturity": "PG",
        "language": "English",
        "director": "Bassam Kurdali",
        "cast": "Tygo Gernandt, Cas Jansen",
        "source_type": "url",
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
        "poster_url": "/posters/elephants-dream.svg",
        "backdrop_url": "/posters/backdrop-elephants-dream.svg",
        "license_note": "CC BY 2.5 — Blender Foundation",
        "resolution_label": "720p",
        "video_codec": "h264",
        "audio_codec": "aac",
        "is_featured": False,
        "is_favourite": False,
    },
    {
        "id": "seed-for-bigger-blazes",
        "title": "Nocturne Run",
        "tagline": "Neon highways, midnight speed, zero witnesses.",
        "description": (
            "A high-contrast test reel designed for benchmarking bitrate efficiency, dark-scene compression, "
            "and adaptive WebRTC framerate pacing on laptops and mobile screens."
        ),
        "year": 2019,
        "duration_seconds": 60,
        "genres": "Thriller, Noir, Test Reel",
        "rating": 7.6,
        "maturity": "PG",
        "language": "English",
        "director": "AFTERDARK Lab",
        "cast": "Open Sample Reel",
        "source_type": "url",
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
        "poster_url": "/posters/nocturne-run.svg",
        "backdrop_url": "/posters/backdrop-nocturne-run.svg",
        "license_note": "Public sample stream — Authorized test reel",
        "resolution_label": "720p",
        "video_codec": "h264",
        "audio_codec": "aac",
        "is_featured": False,
        "is_favourite": False,
    },
    {
        "id": "seed-subaru-escapes",
        "title": "Outback Drift",
        "tagline": "Chasing golden dust past the edge of the map.",
        "description": (
            "Dust plumes, fast pans, and fine sunlit texture ideal for stress-testing motion handling "
            "across Data Saver, Cinema Eco, and Cinema Ultra streaming presets."
        ),
        "year": 2020,
        "duration_seconds": 594,
        "genres": "Documentary, Adventure, Motion Test",
        "rating": 7.5,
        "maturity": "G",
        "language": "English",
        "director": "Open Media Archive",
        "cast": "Field Unit",
        "source_type": "url",
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4",
        "poster_url": "/posters/outback-drift.svg",
        "backdrop_url": "/posters/backdrop-outback-drift.svg",
        "license_note": "Public sample stream — Authorized test reel",
        "resolution_label": "720p",
        "video_codec": "h264",
        "audio_codec": "aac",
        "is_featured": False,
        "is_favourite": False,
    },
]


def seed_database(db: Session) -> None:
    existing_count = db.query(Movie).count()
    if existing_count > 0:
        return

    for item in SEED_MOVIES:
        movie = Movie(**item, is_seeded=True)
        db.add(movie)

    db.flush()

    # Add a sample WebVTT subtitle track for Tears of Steel
    db.add(
        SubtitleTrack(
            movie_id="seed-tears-of-steel",
            label="English (Sample)",
            language="en",
            url="/subtitles/tears-of-steel-en.vtt",
            is_default=True,
        )
    )
    db.add(
        SubtitleTrack(
            movie_id="seed-sintel",
            label="English (Sample)",
            language="en",
            url="/subtitles/sintel-en.vtt",
            is_default=True,
        )
    )

    # Create starter playlists
    p1 = Playlist(
        id="pl-late-night",
        name="Late Night Sci-Fi",
        description="Dark atmospheric picks tailored for OLED screens and low-data watch parties.",
    )
    p2 = Playlist(
        id="pl-benchmarks",
        name="Streaming Benchmarks",
        description="Short high-motion and dark-grain clips to compare AV1, VP9, and H.264 presets.",
    )
    db.add_all([p1, p2])
    db.flush()

    db.add_all(
        [
            PlaylistItem(playlist_id=p1.id, movie_id="seed-tears-of-steel", position=0),
            PlaylistItem(playlist_id=p1.id, movie_id="seed-elephants-dream", position=1),
            PlaylistItem(playlist_id=p1.id, movie_id="seed-sintel", position=2),
            PlaylistItem(playlist_id=p2.id, movie_id="seed-for-bigger-blazes", position=0),
            PlaylistItem(playlist_id=p2.id, movie_id="seed-subaru-escapes", position=1),
            PlaylistItem(playlist_id=p2.id, movie_id="seed-big-buck-bunny", position=2),
        ]
    )
    db.commit()
