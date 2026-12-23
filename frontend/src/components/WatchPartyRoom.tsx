import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Gauge,
  HardDrive,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Send,
  Shield,
  Sliders,
  StopCircle,
  Unlock,
  UserMinus,
  Users,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ChatMessage,
  ClientConfig,
  CodecChoice,
  LiveStreamStats,
  Movie,
  Participant,
  Room,
  StreamPreset,
} from '../types';
import { buildWsUrl } from '../lib/api';
import {
  formatMb,
  getDisplayName,
  getOrSetHostId,
  getParticipantId,
} from '../lib/presets';
import {
  applyPresetToSender,
  applyVideoCodecPreferences,
  createIdleStats,
  getSupportedBrowserCodecs,
  tuneOpusAndBitrateSdp,
  WebRTCStatsMonitor,
} from '../lib/webrtc';
import { AfterdarkSfuClient } from '../lib/sfu';
import { CustomPlayer } from './CustomPlayer';
import { AnalyticsPanel } from './AnalyticsPanel';

interface WatchPartyRoomProps {
  initialRoom: Room;
  movies: Movie[];
  config: ClientConfig | null;
  presets: StreamPreset[];
  onLeave: () => void;
}

const REACTION_EMOJIS = ['🔥', '👏', '😂', '😮', '❤️', '🍿'];

export const WatchPartyRoom: React.FC<WatchPartyRoomProps> = ({
  initialRoom,
  movies,
  config,
  presets,
  onLeave,
}) => {
  const selfId = useMemo(() => {
    const storedHost = getOrSetHostId(initialRoom.code);
    if (storedHost && storedHost === initialRoom.host_id) return storedHost;
    return getParticipantId();
  }, [initialRoom.code, initialRoom.host_id]);

  const selfName = useMemo(() => getDisplayName(), []);
  const browserCodecs = useMemo(() => getSupportedBrowserCodecs(), []);

  const [room, setRoom] = useState<Room>(initialRoom);
  const [isHost, setIsHost] = useState<boolean>(selfId === initialRoom.host_id);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [sideTab, setSideTab] = useState<'chat' | 'people' | 'stream' | 'stats'>('chat');
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<{ id: number; emoji: string }[]>([]);

  // Active media states
  const [activeMovie, setActiveMovie] = useState<Movie | null>(
    movies.find((m) => m.id === initialRoom.movie_id) || null
  );
  const [localFileUrl, setLocalFileUrl] = useState<string | null>(null);
  const [localFileName, setLocalFileName] = useState<string>('');
  const [outgoingMediaStream, setOutgoingMediaStream] = useState<MediaStream | null>(null);
  const [remoteVideoStream, setRemoteVideoStream] = useState<MediaStream | null>(null);
  const [shareLabel, setShareLabel] = useState<string>('');
  const [voiceActive, setVoiceActive] = useState(false);
  const [codecChoice, setCodecChoice] = useState<CodecChoice>('auto');
  const [presetId, setPresetId] = useState<string>(initialRoom.preset_id || 'cinema_eco');
  const [budgetLimitMb, setBudgetLimitMb] = useState<number | null>(1500);
  const [budgetAlerted, setBudgetAlerted] = useState(false);
  const [activeTopology, setActiveTopology] = useState<'p2p' | 'sfu'>('p2p');
  const [sfuStatus, setSfuStatus] = useState<string>('Standby');

  const currentPreset = useMemo(
    () => presets.find((p) => p.id === presetId) || presets[2] || presets[0],
    [presetId, presets]
  );

  const [stats, setStats] = useState<LiveStreamStats>(() =>
    createIdleStats(currentPreset, 0, budgetLimitMb)
  );

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const reconnectAttempts = useRef(0);
  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudios = useRef<Map<string, HTMLAudioElement>>(new Map());
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const localShareStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const statsMonitorRef = useRef<WebRTCStatsMonitor>(new WebRTCStatsMonitor());
  const adaptiveMultiplierRef = useRef<number>(1.0);
  const adaptiveStateRef = useRef<LiveStreamStats['adaptiveState']>('idle');
  const effectiveCapRef = useRef<number | null>(null);
  const sfuRef = useRef<AfterdarkSfuClient | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const suppressSyncRef = useRef(false);
  const mediaRemainingSecRef = useRef(0);

  const canControl = isHost || !room.host_only_controls;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3600);
  }, []);

  // Scroll chat on new message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // Helper to attach active tracks & apply preset bitrate + codec preference
  const attachTracksToPc = useCallback(
    async (pc: RTCPeerConnection) => {
      const existingTrackIds = new Set(
        pc.getSenders().map((s) => s.track?.id).filter(Boolean)
      );
      const tracksToSend: { track: MediaStreamTrack; stream: MediaStream }[] = [];

      if (localShareStreamRef.current) {
        localShareStreamRef.current.getTracks().forEach((track) => {
          tracksToSend.push({ track, stream: localShareStreamRef.current! });
        });
      }
      if (voiceStreamRef.current) {
        voiceStreamRef.current.getAudioTracks().forEach((track) => {
          tracksToSend.push({ track, stream: voiceStreamRef.current! });
        });
      }

      for (const { track, stream } of tracksToSend) {
        if (existingTrackIds.has(track.id)) continue;
        const sender = pc.addTrack(track, stream);
        const transceiver = pc.getTransceivers().find((t) => t.sender === sender);
        if (transceiver && track.kind === 'video') {
          applyVideoCodecPreferences(transceiver, codecChoice);
        }
        const cap = await applyPresetToSender(
          sender,
          currentPreset,
          track.kind as 'video' | 'audio',
          adaptiveMultiplierRef.current
        );
        if (track.kind === 'video' && cap) effectiveCapRef.current = cap;
      }
    },
    [codecChoice, currentPreset]
  );

  // Create or get RTCPeerConnection for a peer (P2P mode)
  const getOrCreatePc = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peerConnections.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers: config?.ice_servers?.length
          ? config.ice_servers
          : [{ urls: 'stun:stun.l.google.com:19302' }],
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require',
      });

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({
            type: 'webrtc_ice',
            target_id: peerId,
            candidate: ev.candidate,
          });
        }
      };

      pc.ontrack = (ev) => {
        if (ev.track.kind === 'video') {
          const incoming = ev.streams[0] || new MediaStream([ev.track]);
          setRemoteVideoStream(incoming);
          setShareLabel('Remote Live Stream');
          ev.track.onended = () => {
            setRemoteVideoStream(null);
            setShareLabel('');
          };
        } else if (ev.track.kind === 'audio') {
          const stream = new MediaStream([ev.track]);
          let audioEl = remoteAudios.current.get(peerId);
          if (!audioEl) {
            audioEl = document.createElement('audio');
            audioEl.autoplay = true;
            audioEl.style.display = 'none';
            document.body.appendChild(audioEl);
            remoteAudios.current.set(peerId, audioEl);
          }
          audioEl.srcObject = stream;
          audioEl.play().catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          showToast('WebRTC peer link connected');
          adaptiveStateRef.current = 'optimal';
        } else if (pc.connectionState === 'failed') {
          showToast('Peer connection failed — attempting ICE restart');
          pc.restartIce();
        }
      };

      peerConnections.current.set(peerId, pc);
      return pc;
    },
    [config?.ice_servers, sendWs, showToast]
  );

  const renegotiateWithPeer = useCallback(
    async (peerId: string) => {
      const pc = getOrCreatePc(peerId);
      await attachTracksToPc(pc);
      const offer = await pc.createOffer();
      const tunedSdp = tuneOpusAndBitrateSdp(
        offer.sdp || '',
        currentPreset.audio_bitrate_kbps
      );
      await pc.setLocalDescription({ type: 'offer', sdp: tunedSdp });
      sendWs({
        type: 'webrtc_offer',
        target_id: peerId,
        sdp: pc.localDescription,
      });
    },
    [attachTracksToPc, currentPreset.audio_bitrate_kbps, getOrCreatePc, sendWs]
  );

  const renegotiateAll = useCallback(async () => {
    const targets = participants.filter((p) => p.id !== selfId);
    for (const peer of targets) {
      await renegotiateWithPeer(peer.id);
    }
  }, [participants, renegotiateWithPeer, selfId]);

  // Apply updated preset limits live to every active RTCPeerConnection sender
  useEffect(() => {
    adaptiveMultiplierRef.current = 1.0;
    peerConnections.current.forEach((pc) => {
      pc.getSenders().forEach(async (sender) => {
        if (!sender.track) return;
        const cap = await applyPresetToSender(
          sender,
          currentPreset,
          sender.track.kind as 'video' | 'audio',
          1.0
        );
        if (sender.track.kind === 'video' && cap) effectiveCapRef.current = cap;
      });
    });
  }, [currentPreset]);

  // WebSocket signaling lifecycle with auto-reconnect
  useEffect(() => {
    let closedByUser = false;

    const connect = () => {
      setWsStatus(reconnectAttempts.current === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(buildWsUrl(room.code, selfId, selfName));
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttempts.current = 0;
        setWsStatus('connected');
      };

      ws.onmessage = async (event) => {
        let data: Record<string, any>;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        switch (data.type) {
          case 'room_snapshot':
            setRoom(data.room);
            setIsHost(Boolean(data.is_host));
            setParticipants(data.participants || []);
            setMessages(data.messages || []);
            if (data.room.preset_id) setPresetId(data.room.preset_id);
            if (data.room.active_topology) setActiveTopology(data.room.active_topology);
            if (data.room.movie_id) {
              const found = movies.find((m) => m.id === data.room.movie_id);
              if (found) setActiveMovie(found);
            }
            break;

          case 'participant_joined':
            setParticipants(data.participants || []);
            if (data.active_topology) setActiveTopology(data.active_topology);
            showToast(`${data.participant?.name || 'Guest'} joined the room`);
            // If we're currently sharing media or voice, immediately offer to new peer
            if (
              (localShareStreamRef.current || voiceStreamRef.current) &&
              data.participant?.id &&
              data.active_topology !== 'sfu'
            ) {
              await renegotiateWithPeer(data.participant.id);
            }
            break;

          case 'participant_left':
            setParticipants(data.participants || []);
            if (data.active_topology) setActiveTopology(data.active_topology);
            if (data.new_host_id === selfId) {
              setIsHost(true);
              showToast('You are now the host of this room.');
            }
            if (data.participant_id) {
              const pc = peerConnections.current.get(data.participant_id);
              if (pc) {
                pc.close();
                peerConnections.current.delete(data.participant_id);
              }
              const audio = remoteAudios.current.get(data.participant_id);
              if (audio) {
                audio.remove();
                remoteAudios.current.delete(data.participant_id);
              }
            }
            break;

          case 'participants_updated':
            setParticipants(data.participants || []);
            break;

          case 'chat_message':
            if (data.message) setMessages((prev) => [...prev.slice(-150), data.message]);
            break;

          case 'reaction': {
            const id = Date.now() + Math.random();
            setFloatingReactions((prev) => [...prev, { id, emoji: data.emoji }]);
            window.setTimeout(() => {
              setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
            }, 2200);
            break;
          }

          case 'sync_playback': {
            const v = videoElRef.current;
            if (!v) break;
            suppressSyncRef.current = true;
            if (Math.abs(v.currentTime - Number(data.position || 0)) > 0.75) {
              v.currentTime = Number(data.position || 0);
            }
            if (typeof data.playback_rate === 'number') {
              v.playbackRate = data.playback_rate;
            }
            if (data.is_playing) {
              v.play().catch(() => {});
            } else {
              v.pause();
            }
            window.setTimeout(() => {
              suppressSyncRef.current = false;
            }, 250);
            break;
          }

          case 'media_changed':
            if (data.media_mode === 'url' && data.movie_id) {
              const m = movies.find((item) => item.id === data.movie_id);
              if (m) {
                setActiveMovie(m);
                setRemoteVideoStream(null);
              }
            }
            if (data.sender_name && data.title) {
              showToast(`${data.sender_name} switched to ${data.title}`);
            }
            break;

          case 'preset_changed':
            if (data.preset_id) {
              setPresetId(data.preset_id);
              showToast(`Preset updated to ${data.preset_id.replace('_', ' ')} by ${data.sender_name}`);
            }
            break;

          case 'room_settings':
            setRoom((prev) => ({
              ...prev,
              ...(data.is_locked !== undefined ? { is_locked: data.is_locked } : {}),
              ...(data.host_only_controls !== undefined
                ? { host_only_controls: data.host_only_controls }
                : {}),
              ...(data.transport_mode ? { transport_mode: data.transport_mode } : {}),
            }));
            if (data.active_topology) setActiveTopology(data.active_topology);
            break;

          case 'host_changed':
            setParticipants(data.participants || []);
            setIsHost(data.host_id === selfId);
            showToast(`Host transferred to ${data.host_name}`);
            break;

          case 'force_mute':
            if (voiceStreamRef.current) {
              voiceStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = false));
              setVoiceActive(false);
              showToast(`Muted by host (${data.by})`);
            }
            break;

          case 'kicked':
            showToast(`You were removed from the room by ${data.by}`);
            closedByUser = true;
            onLeave();
            break;

          case 'webrtc_offer': {
            if (!data.from_id || !data.sdp) break;
            const pc = getOrCreatePc(data.from_id);
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await attachTracksToPc(pc);
            const answer = await pc.createAnswer();
            const tuned = tuneOpusAndBitrateSdp(
              answer.sdp || '',
              currentPreset.audio_bitrate_kbps
            );
            await pc.setLocalDescription({ type: 'answer', sdp: tuned });
            sendWs({
              type: 'webrtc_answer',
              target_id: data.from_id,
              sdp: pc.localDescription,
            });
            break;
          }

          case 'webrtc_answer': {
            if (!data.from_id || !data.sdp) break;
            const pc = peerConnections.current.get(data.from_id);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            }
            break;
          }

          case 'webrtc_ice': {
            if (!data.from_id || !data.candidate) break;
            const pc = getOrCreatePc(data.from_id);
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
            break;
          }

          case 'error':
            if (data.message) showToast(data.message);
            break;
        }
      };

      ws.onclose = () => {
        if (closedByUser) return;
        setWsStatus('reconnecting');
        const delay = Math.min(8000, 1000 * 2 ** reconnectAttempts.current);
        reconnectAttempts.current += 1;
        reconnectTimer.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      peerConnections.current.forEach((pc) => pc.close());
      peerConnections.current.clear();
      remoteAudios.current.forEach((el) => el.remove());
      remoteAudios.current.clear();
      localShareStreamRef.current?.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current?.getTracks().forEach((t) => t.stop());
      sfuRef.current?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.code, selfId, selfName]);

  // Automatic LiveKit SFU connect when room switches to SFU and configured
  useEffect(() => {
    if (activeTopology !== 'sfu' || !config?.livekit_configured) return;
    if (sfuRef.current?.isConnected()) return;

    const sfu = new AfterdarkSfuClient({
      onRemoteVideo: (track, name) => {
        if (track) {
          setRemoteVideoStream(new MediaStream([track]));
          setShareLabel(`${name} (SFU)`);
        } else {
          setRemoteVideoStream(null);
          setShareLabel('');
        }
      },
      onRemoteAudio: (track, pid) => {
        const audio = document.createElement('audio');
        audio.autoplay = true;
        audio.srcObject = new MediaStream([track]);
        document.body.appendChild(audio);
        remoteAudios.current.set(`sfu-${pid}`, audio);
      },
      onStatus: setSfuStatus,
      onError: (msg) => {
        setSfuStatus('SFU unavailable');
        showToast(msg);
      },
    });
    sfuRef.current = sfu;
    sfu.connect(room.code, selfId, selfName);
  }, [activeTopology, config?.livekit_configured, room.code, selfId, selfName, showToast]);

  // Real WebRTC getStats() polling & Smart Data-Saving Adaptive Controller
  useEffect(() => {
    const timer = window.setInterval(async () => {
      const firstPc = peerConnections.current.values().next().value as RTCPeerConnection | undefined;
      if (!firstPc) {
        setStats(createIdleStats(currentPreset, mediaRemainingSecRef.current, budgetLimitMb));
        return;
      }

      const sampled = await statsMonitorRef.current.sample(
        firstPc,
        currentPreset,
        mediaRemainingSecRef.current,
        budgetLimitMb,
        adaptiveStateRef.current,
        effectiveCapRef.current,
        'webrtc_p2p'
      );
      setStats(sampled);

      // Budget alert notification (triggers once at >= 80%)
      if (sampled.budgetPercent !== null && sampled.budgetPercent >= 80 && !budgetAlerted) {
        setBudgetAlerted(true);
        showToast(
          `Data budget alert: ${sampled.budgetPercent.toFixed(0)}% used (${formatMb(sampled.budgetUsedMb)})`
        );
      }

      // Smart congestion control: throttle video bitrate on packet loss or high RTT
      const highLoss = sampled.packetLossPct !== null && sampled.packetLossPct > 4.0;
      const highRtt = sampled.rttMs !== null && sampled.rttMs > 240;
      if (highLoss || highRtt) {
        const nextMult = Math.max(0.45, adaptiveMultiplierRef.current * 0.8);
        if (nextMult < adaptiveMultiplierRef.current - 0.02) {
          adaptiveMultiplierRef.current = nextMult;
          adaptiveStateRef.current = 'throttled';
          for (const sender of firstPc.getSenders()) {
            if (sender.track?.kind === 'video') {
              const cap = await applyPresetToSender(sender, currentPreset, 'video', nextMult);
              if (cap) effectiveCapRef.current = cap;
            }
          }
        }
      } else if (
        adaptiveMultiplierRef.current < 1.0 &&
        (sampled.packetLossPct === null || sampled.packetLossPct < 1.0) &&
        (sampled.rttMs === null || sampled.rttMs < 130)
      ) {
        const nextMult = Math.min(1.0, adaptiveMultiplierRef.current + 0.08);
        adaptiveMultiplierRef.current = nextMult;
        adaptiveStateRef.current = nextMult >= 0.99 ? 'optimal' : 'recovering';
        for (const sender of firstPc.getSenders()) {
          if (sender.track?.kind === 'video') {
            const cap = await applyPresetToSender(sender, currentPreset, 'video', nextMult);
            if (cap) effectiveCapRef.current = cap;
          }
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [budgetAlerted, budgetLimitMb, currentPreset, showToast]);

  // Share Screen / Window / Browser Tab (with audio capture where browser/OS permits)
  const startScreenShare = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: currentPreset.width, max: currentPreset.width },
          height: { ideal: currentPreset.height, max: currentPreset.height },
          frameRate: { ideal: currentPreset.target_fps, max: currentPreset.max_fps },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      localShareStreamRef.current?.getTracks().forEach((t) => t.stop());
      localShareStreamRef.current = stream;
      setOutgoingMediaStream(stream);
      const hasAudio = stream.getAudioTracks().length > 0;
      setShareLabel(hasAudio ? 'Screen Share (Video + Audio)' : 'Screen Share (Video only — no audio selected)');
      sendWs({ type: 'participant_state', media_sharing: true });
      sendWs({ type: 'change_media', media_mode: 'screen', title: 'Screen Share' });

      stream.getVideoTracks()[0].onended = () => stopSharing();

      if (activeTopology === 'sfu' && sfuRef.current?.isConnected()) {
        await sfuRef.current.publishStream(stream, currentPreset);
      } else {
        await renegotiateAll();
      }
      showToast(
        hasAudio
          ? 'Sharing screen with captured audio.'
          : 'Sharing screen (no system/tab audio captured by browser).'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Screen share cancelled or blocked');
    }
  };

  // Stream a local video file via HTMLVideoElement.captureStream() (low-RAM on M1 8GB)
  const handleLocalFilePicked = (file: File) => {
    if (localFileUrl) URL.revokeObjectURL(localFileUrl);
    const objectUrl = URL.createObjectURL(file);
    setLocalFileUrl(objectUrl);
    setLocalFileName(file.name);
    setActiveMovie(null);
    setRemoteVideoStream(null);
    sendWs({ type: 'change_media', media_mode: 'local', title: file.name });

    // Capture stream once the video element starts playing
    window.setTimeout(async () => {
      const v = videoElRef.current as (HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      }) | null;
      if (!v) return;
      await v.play().catch(() => {});
      const captureFn = v.captureStream || v.mozCaptureStream;
      if (!captureFn) {
        showToast('Your browser does not support video.captureStream(). Use Screen Share instead.');
        return;
      }
      const captured = captureFn.call(v);
      localShareStreamRef.current = captured;
      sendWs({ type: 'participant_state', media_sharing: true });
      if (activeTopology === 'sfu' && sfuRef.current?.isConnected()) {
        await sfuRef.current.publishStream(captured, currentPreset);
      } else {
        await renegotiateAll();
      }
      showToast(`Streaming local file "${file.name}" directly over WebRTC.`);
    }, 350);
  };

  const stopSharing = () => {
    localShareStreamRef.current?.getTracks().forEach((t) => t.stop());
    localShareStreamRef.current = null;
    setOutgoingMediaStream(null);
    setShareLabel('');
    if (localFileUrl) {
      URL.revokeObjectURL(localFileUrl);
      setLocalFileUrl(null);
      setLocalFileName('');
    }
    sendWs({ type: 'participant_state', media_sharing: false });
    statsMonitorRef.current.reset();
    showToast('Stopped sharing live stream.');
  };

  const toggleVoice = async () => {
    if (voiceActive) {
      voiceStreamRef.current?.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current = null;
      setVoiceActive(false);
      sendWs({ type: 'participant_state', voice_active: false });
      if (sfuRef.current?.isConnected()) await sfuRef.current.setMicEnabled(false);
      return;
    }
    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      voiceStreamRef.current = mic;
      setVoiceActive(true);
      sendWs({ type: 'participant_state', voice_active: true });
      if (activeTopology === 'sfu' && sfuRef.current?.isConnected()) {
        await sfuRef.current.setMicEnabled(true);
      } else {
        await renegotiateAll();
      }
      showToast('Voice chat enabled (Opus compressed).');
    } catch {
      showToast('Microphone permission denied or unavailable.');
    }
  };

  const copyInviteLink = async () => {
    const link = `${window.location.origin}/?room=${room.code}`;
    await navigator.clipboard.writeText(link).catch(() => {});
    setCopied(true);
    showToast('Invite link copied to clipboard.');
    window.setTimeout(() => setCopied(false), 1800);
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendWs({ type: 'chat', content: chatInput.trim() });
    setChatInput('');
  };

  const playerTitle =
    shareLabel || localFileName || activeMovie?.title || `${room.name} — Ready to Stream`;
  const activeStreamForPlayer = outgoingMediaStream || remoteVideoStream;
  const activeSrcForPlayer = activeStreamForPlayer
    ? undefined
    : localFileUrl || activeMovie?.video_url || undefined;

  return (
    <div className="fixed inset-0 z-50 bg-[#050509] text-zinc-100 flex flex-col">
      {/* Top Room Bar */}
      <header className="h-14 shrink-0 px-3 sm:px-5 border-b border-white/[0.08] bg-[#09090f]/95 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onLeave}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 transition"
            title="Leave room"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-sm sm:text-base text-white truncate">
                {room.name}
              </h2>
              <span className="hidden sm:inline px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/10 text-[10px] font-mono text-[#ecc581]">
                {activeTopology === 'sfu' ? 'SFU · LIVEKIT' : 'P2P · WEBRTC'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
              <span className="flex items-center gap-1">
                {wsStatus === 'connected' ? (
                  <Wifi className="w-3 h-3 text-emerald-400" />
                ) : (
                  <WifiOff className="w-3 h-3 text-amber-400" />
                )}
                {wsStatus}
              </span>
              <span>· {participants.length} watching</span>
              <span className="hidden md:inline">· {currentPreset.name} ({currentPreset.height}p)</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={copyInviteLink}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-xs font-mono text-zinc-100 transition"
            title="Copy room invite link"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{room.code}</span>
          </button>

          <button
            onClick={() => setSideTab('stats')}
            className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono border transition ${
              sideTab === 'stats'
                ? 'bg-[#e53955] border-[#e53955] text-white'
                : 'bg-white/[0.06] border-white/10 text-zinc-200 hover:bg-white/15'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{stats.rttMs !== null ? `${stats.rttMs} ms` : 'Stats'}</span>
          </button>
        </div>
      </header>

      {/* Main Split Stage */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Video Theatre Area */}
        <div className="flex-1 min-h-0 flex flex-col bg-black relative">
          <div className="flex-1 min-h-0 relative">
            {activeStreamForPlayer || activeSrcForPlayer ? (
              <CustomPlayer
                src={activeSrcForPlayer}
                mediaStream={activeStreamForPlayer}
                poster={activeMovie?.backdrop_url || activeMovie?.poster_url}
                title={playerTitle}
                subtitle={activeMovie?.tagline || (shareLabel ? 'Low-latency WebRTC Stream' : undefined)}
                subtitles={activeMovie?.subtitles || []}
                isLiveStream={Boolean(activeStreamForPlayer)}
                canControl={canControl}
                stats={stats}
                preset={currentPreset}
                videoRefExternal={videoElRef}
                onTimeUpdateExternal={(cur, dur) => {
                  mediaRemainingSecRef.current = dur > 0 ? Math.max(0, dur - cur) : 0;
                }}
                onSyncPlay={(pos) => {
                  if (!suppressSyncRef.current) {
                    sendWs({ type: 'sync_playback', action: 'play', position: pos, is_playing: true });
                  }
                }}
                onSyncPause={(pos) => {
                  if (!suppressSyncRef.current) {
                    sendWs({ type: 'sync_playback', action: 'pause', position: pos, is_playing: false });
                  }
                }}
                onSyncSeek={(pos) => {
                  if (!suppressSyncRef.current) {
                    sendWs({
                      type: 'sync_playback',
                      action: 'seek',
                      position: pos,
                      is_playing: !videoElRef.current?.paused,
                    });
                  }
                }}
                onSyncRate={(rate) => {
                  sendWs({
                    type: 'sync_playback',
                    action: 'rate',
                    position: videoElRef.current?.currentTime || 0,
                    is_playing: !videoElRef.current?.paused,
                    playback_rate: rate,
                  });
                }}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#0b0b12] to-[#050508]">
                <div className="w-16 h-16 rounded-2xl bg-[#e53955]/15 border border-[#e53955]/35 flex items-center justify-center mb-4">
                  <MonitorUp className="w-8 h-8 text-[#f25670]" />
                </div>
                <h3 className="font-display font-bold text-xl text-white mb-1.5">
                  Room Ready for Screening
                </h3>
                <p className="text-sm text-zinc-400 max-w-md mb-6">
                  Share a screen, window, or browser tab with audio, stream a local movie file directly over WebRTC, or pick a film from your library.
                </p>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    onClick={startScreenShare}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-sm font-semibold shadow-glow"
                  >
                    <MonitorUp className="w-4 h-4" />
                    Share Screen
                  </button>
                  <label className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-zinc-100 text-sm font-semibold cursor-pointer">
                    <HardDrive className="w-4 h-4" />
                    Stream Local File
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleLocalFilePicked(f);
                      }}
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Floating Reactions */}
            <div className="pointer-events-none absolute bottom-20 right-6 flex flex-col gap-1 z-30">
              {floatingReactions.map((r) => (
                <div key={r.id} className="text-3xl animate-fade-in">
                  {r.emoji}
                </div>
              ))}
            </div>

            {/* Toast */}
            {toast && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full glass-strong border border-white/15 text-xs text-zinc-100 shadow-2xl animate-fade-in">
                {toast}
              </div>
            )}
          </div>

          {/* Bottom Room Quick Action Strip */}
          <div className="shrink-0 px-3 sm:px-5 py-2.5 bg-[#09090f] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2">
              {outgoingMediaStream || localFileUrl ? (
                <button
                  onClick={stopSharing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-semibold hover:bg-red-500/30"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  Stop Sharing
                </button>
              ) : (
                <button
                  onClick={startScreenShare}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white text-xs font-semibold"
                >
                  <MonitorUp className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Share Screen</span>
                  <span className="sm:hidden">Share</span>
                </button>
              )}

              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/10 text-zinc-200 text-xs font-medium cursor-pointer">
                <HardDrive className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Local File</span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLocalFilePicked(f);
                  }}
                />
              </label>

              <button
                onClick={toggleVoice}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  voiceActive
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                    : 'bg-white/[0.07] border-white/10 text-zinc-200 hover:bg-white/[0.13]'
                }`}
              >
                {voiceActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{voiceActive ? 'Voice On' : 'Voice'}</span>
              </button>
            </div>

            {/* Reactions */}
            <div className="flex items-center gap-1">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => sendWs({ type: 'reaction', emoji })}
                  className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-sm transition active:scale-125"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Companion Sidebar */}
        <aside className="w-full lg:w-[345px] xl:w-[375px] shrink-0 bg-[#0b0b12] border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col max-h-[42vh] lg:max-h-none">
          {/* Tabs */}
          <div className="grid grid-cols-4 border-b border-white/[0.08] text-xs font-semibold shrink-0">
            {[
              { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-3.5 h-3.5" /> },
              { id: 'people', label: `Crew (${participants.length})`, icon: <Users className="w-3.5 h-3.5" /> },
              { id: 'stream', label: 'Quality', icon: <Sliders className="w-3.5 h-3.5" /> },
              { id: 'stats', label: 'Stats', icon: <Activity className="w-3.5 h-3.5" /> },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setSideTab(t.id as typeof sideTab)}
                className={`flex items-center justify-center gap-1 py-3 border-b-2 transition ${
                  sideTab === t.id
                    ? 'border-[#e53955] text-white bg-white/[0.03]'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.icon}
                <span className="hidden xl:inline">{t.label}</span>
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="flex-1 min-h-0 overflow-y-auto cinema-scrollbar p-3.5">
            {sideTab === 'chat' && (
              <div className="flex flex-col h-full">
                <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                  {messages.length === 0 && (
                    <p className="text-xs text-zinc-500 text-center py-8">
                      No messages yet. Say hello to the room.
                    </p>
                  )}
                  {messages.map((m) =>
                    m.kind === 'system' ? (
                      <div key={m.id} className="text-[11px] text-center text-zinc-500 italic py-0.5">
                        {m.content}
                      </div>
                    ) : (
                      <div
                        key={m.id}
                        className={`rounded-2xl px-3 py-2 text-xs ${
                          m.sender_id === selfId
                            ? 'bg-[#e53955]/18 border border-[#e53955]/30 ml-6'
                            : 'bg-white/[0.05] border border-white/[0.06] mr-6'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="font-semibold text-[#ecc581] text-[11px]">
                            {m.sender_name}
                          </span>
                          <span className="text-[9px] text-zinc-500 font-mono">
                            {new Date(m.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-zinc-100 leading-relaxed break-words">{m.content}</p>
                      </div>
                    )
                  )}
                  <div ref={chatEndRef} />
                </div>
              </div>
            )}

            {sideTab === 'people' && (
              <div className="space-y-3">
                {isHost && (
                  <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-3 space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#ecc581] flex items-center gap-1.5">
                      <Shield className="w-3 h-3" /> Host Controls
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          sendWs({
                            type: 'host_action',
                            action: 'toggle_lock',
                            is_locked: !room.is_locked,
                          })
                        }
                        className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-medium border ${
                          room.is_locked
                            ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                            : 'bg-white/[0.06] border-white/10 text-zinc-200'
                        }`}
                      >
                        {room.is_locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        {room.is_locked ? 'Locked' : 'Lock Room'}
                      </button>
                      <button
                        onClick={() =>
                          sendWs({
                            type: 'host_action',
                            action: 'toggle_host_controls',
                            host_only_controls: !room.host_only_controls,
                          })
                        }
                        className={`flex-1 py-1.5 rounded-xl text-xs font-medium border ${
                          room.host_only_controls
                            ? 'bg-[#e53955]/20 border-[#e53955]/40 text-[#ff8aa0]'
                            : 'bg-white/[0.06] border-white/10 text-zinc-200'
                        }`}
                      >
                        {room.host_only_controls ? 'Host-Only Sync' : 'Open Sync'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  {participants.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                          <span className="truncate">{p.name}</span>
                          {p.is_host && <Crown className="w-3.5 h-3.5 text-[#ecc581] shrink-0" />}
                          {p.id === selfId && (
                            <span className="text-[10px] text-zinc-500 font-mono">(you)</span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-400">
                          {p.media_sharing ? 'Sharing video · ' : ''}
                          {p.voice_active ? 'Voice live' : 'Muted'}
                        </div>
                      </div>
                      {isHost && p.id !== selfId && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() =>
                              sendWs({ type: 'host_action', action: 'mute_participant', target_id: p.id })
                            }
                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-amber-500/20 text-zinc-300 hover:text-amber-200"
                            title="Mute mic"
                          >
                            <VolumeX className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              sendWs({ type: 'host_action', action: 'promote_host', target_id: p.id })
                            }
                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-[#ecc581]/20 text-zinc-300 hover:text-[#ecc581]"
                            title="Make host"
                          >
                            <Crown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              sendWs({ type: 'host_action', action: 'kick_participant', target_id: p.id })
                            }
                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-red-500/25 text-zinc-300 hover:text-red-300"
                            title="Remove"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {sideTab === 'stream' && (
              <div className="space-y-4">
                {/* Switch library movie */}
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5">
                    Room Movie
                  </label>
                  <select
                    value={activeMovie?.id || ''}
                    disabled={!canControl}
                    onChange={(e) => {
                      const picked = movies.find((m) => m.id === e.target.value);
                      if (picked) {
                        stopSharing();
                        setActiveMovie(picked);
                        sendWs({
                          type: 'change_media',
                          media_mode: 'url',
                          movie_id: picked.id,
                          title: picked.title,
                        });
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-cinema-900 border border-white/10 text-xs text-white"
                  >
                    <option value="">Select movie from library...</option>
                    {movies.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Streaming Presets */}
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5">
                    Streaming Preset Targets
                  </div>
                  <div className="space-y-1.5">
                    {presets.map((p) => {
                      const active = presetId === p.id;
                      return (
                        <button
                          key={p.id}
                          disabled={!canControl}
                          onClick={() => {
                            setPresetId(p.id);
                            sendWs({ type: 'change_preset', preset_id: p.id });
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition ${
                            active
                              ? 'bg-[#e53955]/18 border-[#e53955]/60 text-white'
                              : 'bg-white/[0.03] border-white/[0.07] text-zinc-300 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-semibold">
                              {p.name} <span className="font-mono text-zinc-400">{p.height}p</span>
                            </div>
                            <div className="text-[10px] text-zinc-500">{p.target_fps} FPS target</div>
                          </div>
                          <div className="text-right font-mono text-[10px]">
                            <div className="text-[#ecc581]">{p.total_bitrate_mbps} Mbps</div>
                            <div className="text-zinc-500">~{p.estimated_label}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Codec Preferences */}
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5">
                    Preferred Video Codec
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['auto', 'av1', 'vp9', 'h264'] as CodecChoice[]).map((c) => (
                      <button
                        key={c}
                        onClick={() => setCodecChoice(c)}
                        className={`py-1.5 rounded-lg text-[11px] font-mono uppercase border ${
                          codecChoice === c
                            ? 'bg-white text-[#07070c] border-white font-bold'
                            : 'bg-white/[0.04] text-zinc-300 border-white/10'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-mono">
                    <span className={browserCodecs.av1 ? 'text-emerald-300' : 'text-zinc-600'}>
                      AV1 {browserCodecs.av1 ? '✓' : '×'}
                    </span>
                    <span className={browserCodecs.vp9 ? 'text-emerald-300' : 'text-zinc-600'}>
                      VP9 {browserCodecs.vp9 ? '✓' : '×'}
                    </span>
                    <span className={browserCodecs.h264 ? 'text-emerald-300' : 'text-zinc-600'}>
                      H.264 {browserCodecs.h264 ? '✓' : '×'}
                    </span>
                    <span className={browserCodecs.opus ? 'text-emerald-300' : 'text-zinc-600'}>
                      Opus {browserCodecs.opus ? '✓' : '×'}
                    </span>
                  </div>
                </div>

                {/* Session Data Budget */}
                <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-3">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="flex items-center gap-1.5 text-zinc-300 font-medium">
                      <Gauge className="w-3.5 h-3.5 text-[#ecc581]" />
                      Session Data Budget
                    </span>
                    <span className="font-mono text-[#ecc581]">
                      {budgetLimitMb ? formatMb(budgetLimitMb) : 'Unlimited'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4000}
                    step={100}
                    value={budgetLimitMb ?? 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setBudgetLimitMb(val === 0 ? null : val);
                      setBudgetAlerted(false);
                    }}
                    className="cinema-range w-full"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-zinc-500 mt-1">
                    <span>Off</span>
                    <span>1 GB</span>
                    <span>2 GB</span>
                    <span>4 GB</span>
                  </div>
                </div>

                <div className="text-[10px] font-mono text-zinc-500 bg-white/[0.02] border border-white/[0.06] rounded-xl p-2.5">
                  Topology: <strong className="text-zinc-200">{activeTopology.toUpperCase()}</strong>
                  {activeTopology === 'sfu' && !config?.livekit_configured
                    ? ' (Start LiveKit server & configure LIVEKIT_URL for 3+ peer SFU)'
                    : activeTopology === 'sfu'
                    ? ` · ${sfuStatus}`
                    : ' (Direct peer-to-peer connection for 2 viewers)'}
                </div>
              </div>
            )}

            {sideTab === 'stats' && (
              <AnalyticsPanel stats={stats} preset={currentPreset} />
            )}
          </div>

          {/* Chat Composer */}
          {sideTab === 'chat' && (
            <form
              onSubmit={sendChat}
              className="p-3 border-t border-white/[0.08] flex items-center gap-2 shrink-0 bg-[#09090f]"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Say something to the room..."
                className="flex-1 px-3.5 py-2 rounded-full bg-white/[0.06] border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#e53955]"
              />
              <button
                type="submit"
                className="p-2 rounded-full bg-[#e53955] hover:bg-[#f25670] text-white transition"
                aria-label="Send message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
};
