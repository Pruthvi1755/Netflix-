import { Room as LiveKitRoom, RoomEvent, Track, RemoteTrack } from 'livekit-client';
import { api } from './api';
import { StreamPreset } from '../types';

export interface SfuCallbacks {
  onRemoteVideo: (track: MediaStreamTrack | null, participantName: string) => void;
  onRemoteAudio: (track: MediaStreamTrack, participantId: string) => void;
  onStatus: (status: string) => void;
  onError: (message: string) => void;
}

/**
 * LiveKit SFU transport adapter used automatically when rooms exceed 2 participants
 * and the backend has LIVEKIT_URL + credentials configured.
 */
export class AfterdarkSfuClient {
  private room: LiveKitRoom | null = null;
  private callbacks: SfuCallbacks;

  constructor(callbacks: SfuCallbacks) {
    this.callbacks = callbacks;
  }

  public isConnected(): boolean {
    return this.room?.state === 'connected';
  }

  public async connect(
    roomCode: string,
    participantId: string,
    participantName: string
  ): Promise<boolean> {
    try {
      const { token, url } = await api.livekitToken(roomCode, participantId, participantName);
      const room = new LiveKitRoom({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: { width: 1280, height: 720, frameRate: 24 },
        },
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant) => {
        if (track.kind === Track.Kind.Video && track.mediaStreamTrack) {
          this.callbacks.onRemoteVideo(track.mediaStreamTrack, participant.name || participant.identity);
        } else if (track.kind === Track.Kind.Audio && track.mediaStreamTrack) {
          this.callbacks.onRemoteAudio(track.mediaStreamTrack, participant.identity);
        }
      });

      room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Video) {
          this.callbacks.onRemoteVideo(null, '');
        }
      });

      room.on(RoomEvent.Disconnected, () => {
        this.callbacks.onStatus('SFU disconnected');
      });

      await room.connect(url, token);
      this.room = room;
      this.callbacks.onStatus('SFU connected (LiveKit)');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to LiveKit SFU';
      this.callbacks.onError(msg);
      return false;
    }
  }

  public async publishStream(stream: MediaStream, preset: StreamPreset): Promise<void> {
    if (!this.room) return;
    const videoTrack = stream.getVideoTracks()[0];
    const audioTrack = stream.getAudioTracks()[0];
    if (videoTrack) {
      await this.room.localParticipant.publishTrack(videoTrack, {
        source: Track.Source.ScreenShare,
        videoEncoding: {
          maxBitrate: preset.video_bitrate_kbps * 1000,
          maxFramerate: preset.target_fps,
        },
        simulcast: true,
        videoCodec: 'vp9',
      });
    }
    if (audioTrack) {
      await this.room.localParticipant.publishTrack(audioTrack, {
        source: Track.Source.ScreenShareAudio,
        dtx: true,
      });
    }
  }

  public async setMicEnabled(enabled: boolean): Promise<void> {
    if (!this.room) return;
    await this.room.localParticipant.setMicrophoneEnabled(enabled);
  }

  public async disconnect(): Promise<void> {
    if (this.room) {
      await this.room.disconnect();
      this.room = null;
    }
  }
}
