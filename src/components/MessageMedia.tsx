import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, FileText, Pause, Play } from 'lucide-react';
import { durationLabel, formatBytes } from '../lib/format';
import { resolveMedia } from '../lib/mediaCache';
import type { Message } from '../lib/types';

const VOICE_BARS = [
  0.35, 0.58, 0.42, 0.76, 0.52, 0.9, 0.62, 0.4, 0.72, 0.48, 0.84, 0.56, 0.38, 0.68, 0.92,
  0.5, 0.74, 0.44, 0.64, 0.86, 0.54, 0.36, 0.7, 0.6, 0.8, 0.46, 0.66, 0.92, 0.52, 0.4,
];

/**
 * WhatsApp-style media bubble: thumbnails are cached to the device the first
 * time they appear; videos and voice notes are cached when played, so they
 * replay offline.
 */
export function MessageMedia({ message }: { message: Message }) {
  const remotePhoto = message.thumbnailUrl ?? message.mediaUrl ?? '';
  // `mediaUrl` is a signed, inline-friendly URL; `downloadUrl` forces a file
  // download (good for documents, bad for <video>/<audio> playback).
  const remoteVideo = message.mediaUrl ?? message.downloadUrl ?? '';
  const remoteAudio = message.mediaUrl ?? message.downloadUrl ?? '';

  const [photo, setPhoto] = useState(remotePhoto);
  const [video, setVideo] = useState(remoteVideo);
  const [audio, setAudio] = useState(remoteAudio);
  const [caching, setCaching] = useState(false);

  useEffect(() => {
    setPhoto(remotePhoto);
    if (!remotePhoto || message.type !== 'photo') return;
    let alive = true;
    void resolveMedia(remotePhoto, 'image').then((src) => {
      if (alive) setPhoto(src);
    });
    return () => {
      alive = false;
    };
  }, [remotePhoto, message.type]);

  const cacheThenUse = async (kind: 'video' | 'audio') => {
    if (caching || !Capacitor.isNativePlatform()) return;
    const remote = kind === 'video' ? remoteVideo : remoteAudio;
    if (!remote) return;
    setCaching(true);
    const local = await resolveMedia(remote, kind);
    if (local !== remote) {
      if (kind === 'video') setVideo(local);
      else setAudio(local);
    }
    setCaching(false);
  };

  if (message.type === 'photo') {
    return (
      <div className="bubble-media">
        <img
          src={photo}
          alt="Photo"
          loading="lazy"
          onClick={() => {
            const url = message.downloadUrl ?? message.mediaUrl;
            if (url) window.open(url, '_blank', 'noopener');
          }}
        />
      </div>
    );
  }

  if (message.type === 'video') {
    return (
      <div className="bubble-media video">
        <video
          controls
          playsInline
          preload="metadata"
          poster={photo || undefined}
          src={video || undefined}
          onPlay={() => void cacheThenUse('video')}
        />
        {caching && (
          <span className="media-saving">
            <Download size={12} /> Saving…
          </span>
        )}
      </div>
    );
  }

  if (message.type === 'audio') {
    return (
      <VoiceNote
        src={audio}
        duration={message.duration}
        onPlay={() => void cacheThenUse('audio')}
      />
    );
  }

  const fileName = message.text?.trim() || 'Document';
  const format = message.mediaFormat?.toUpperCase();

  return (
    <a
      className="file-row"
      href={message.downloadUrl ?? message.mediaUrl ?? '#'}
      target="_blank"
      rel="noreferrer"
    >
      <span className="file-icon">
        <FileText size={18} />
      </span>
      <span className="file-details">
        <strong title={fileName}>{fileName}</strong>
        <span>
          {format ? `${format} · ` : ''}
          {formatBytes(message.fileSize) || 'File'}
        </span>
      </span>
      <span className="file-download">
        <Download size={16} />
      </span>
    </a>
  );
}

function VoiceNote({
  src,
  duration,
  onPlay,
}: {
  src: string;
  duration: number | null;
  onPlay: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTime = () => {
      const total =
        Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration ?? 0;
      setElapsed(audio.currentTime);
      setProgress(total > 0 ? Math.min(audio.currentTime / total, 1) : 0);
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      setElapsed(0);
    };
    const onPause = () => setPlaying(false);
    const onPlayEvent = () => setPlaying(true);

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlayEvent);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlayEvent);
    };
  }, [duration]);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      onPlay();
      await audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  };

  const shown = playing || elapsed > 0 ? elapsed : duration ?? 0;

  return (
    <div className="bubble-media audio">
      <audio ref={audioRef} preload="metadata" src={src || undefined} />
      <div className="voice-row">
        <button
          type="button"
          className="voice-play"
          onClick={() => void toggle()}
          aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
        </button>
        <div className="voice-track">
          <div className="voice-bars" aria-hidden>
            {VOICE_BARS.map((height, index) => (
              <span
                key={index}
                className={index / VOICE_BARS.length <= progress ? 'on' : ''}
                style={{ height: `${Math.round(height * 100)}%` }}
              />
            ))}
          </div>
          <span className="voice-time">{durationLabel(shown) || '0:00'}</span>
        </div>
      </div>
    </div>
  );
}
