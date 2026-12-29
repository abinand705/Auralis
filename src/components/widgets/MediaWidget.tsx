import type { MouseEvent } from "react";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Disc3,
  ExternalLink,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { SHELL_EVENTS, type MediaStatus, type ResolvedTheme } from "../../types/shell";
import { useMediaPosition } from "../../hooks/useMediaPosition";
import {
  getConfiguredMusicUrl,
  getMusicLaunchUri,
  getMusicPlatformMeta,
  toSoundCloudEmbedUrl,
  toSpotifyEmbedUrl,
} from "../../utils/music";
import { DEFAULT_SETTINGS, type MusicSettings, type WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

interface Track {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  artGradient: string;
}

const SAMPLE_PLAYLIST: Track[] = [
  {
    id: "aurora-drift",
    title: "Morning Mist",
    artist: "Auralis Sessions",
    durationSec: 238,
    artGradient: "linear-gradient(135deg, #6bbf8a 0%, #5ca8d6 100%)",
  },
  {
    id: "soft-horizon",
    title: "Soft Horizon",
    artist: "Kiran & Co.",
    durationSec: 196,
    artGradient: "linear-gradient(135deg, #8b85e8 0%, #64b5f6 100%)",
  },
  {
    id: "calm-rain",
    title: "Quiet Rain",
    artist: "Western Ghats Lo-Fi",
    durationSec: 264,
    artGradient: "linear-gradient(135deg, #52a39e 0%, #8ad19f 100%)",
  },
];

function formatTime(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export interface MediaWidgetProps {
  music?: MusicSettings;
  resolvedTheme?: ResolvedTheme;
  shape?: WidgetShapeId;
}

export function MediaWidget({
  music = DEFAULT_SETTINGS.music,
  resolvedTheme = "light",
  shape = "scalloped",
}: MediaWidgetProps) {
  // Live Windows GSMTC media session when available
  const [liveMedia, setLiveMedia] = useState<MediaStatus | null>(null);
  const [failedArtSrc, setFailedArtSrc] = useState<string | null>(null);
  const [loadedArtSrc, setLoadedArtSrc] = useState<string | null>(null);
  const liveDisplayPos = useMediaPosition(liveMedia);

  // Fallback local demo playlist when nothing is playing in Windows
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(102);
  const [playHint, setPlayHint] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    let unlisten: (() => void) | undefined;

    const pollMedia = async () => {
      try {
        const status = await invoke<MediaStatus | null>("get_media_status");
        if (isMounted) setLiveMedia(status);
      } catch {
        // Running outside Tauri or GSMTC unavailable.
      }
    };

    void pollMedia();
    const interval = window.setInterval(() => void pollMedia(), 2000);

    void listen<MediaStatus | null>(SHELL_EVENTS.MEDIA_STATUS_CHANGED, (event) => {
      if (isMounted) setLiveMedia(event.payload);
    })
      .then((fn) => {
        if (isMounted) unlisten = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      window.clearInterval(interval);
      if (unlisten) unlisten();
    };
  }, []);

  const meta = getMusicPlatformMeta(music.provider);
  const configuredUrl = getConfiguredMusicUrl(music);
  const launchUri = getMusicLaunchUri(music);
  const hasLinkedPlatform = music.provider !== "system";
  const hasConfiguredUrl = hasLinkedPlatform && configuredUrl.length > 0;

  const embedUrl =
    music.provider === "spotify"
      ? toSpotifyEmbedUrl(configuredUrl, resolvedTheme)
      : music.provider === "soundcloud"
      ? toSoundCloudEmbedUrl(configuredUrl)
      : null;

  // Show embedded player when configured AND either auto-fallback is off or nothing is actively playing via GSMTC.
  const shouldShowEmbed =
    hasConfiguredUrl &&
    Boolean(embedUrl) &&
    (!music.autoFallbackToSystem || !liveMedia?.is_playing);

  const track = SAMPLE_PLAYLIST[trackIndex];

  useEffect(() => {
    if (liveMedia || shouldShowEmbed || !isPlaying) return;

    const timer = window.setInterval(() => {
      setElapsedSec((prev) => {
        if (prev + 1 < track.durationSec) return prev + 1;
        if (isRepeat) return 0;

        setTrackIndex((current) =>
          isShuffle
            ? (current + 1 + Math.floor(Math.random() * (SAMPLE_PLAYLIST.length - 1))) %
              SAMPLE_PLAYLIST.length
            : (current + 1) % SAMPLE_PLAYLIST.length
        );
        return 0;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [liveMedia, shouldShowEmbed, isPlaying, isRepeat, isShuffle, track.durationSec]);

  const handleOpenPlatform = () => {
    if (!launchUri) return;
    void invoke("open_system_uri", { uri: launchUri }).catch((err) => {
      console.warn("[Auralis Media] Failed to open platform:", err);
    });
  };

  const sendMediaControl = (action: "play_pause" | "next" | "prev") => {
    void invoke("media_control", { action })
      .then(() => {
        window.setTimeout(() => {
          void invoke<MediaStatus | null>("get_media_status")
            .then((status) => setLiveMedia(status))
            .catch(() => {});
        }, 250);
      })
      .catch((err) => {
        console.warn(`[Auralis Media] Failed ${action}:`, err);
      });
  };

  const handlePrev = () => {
    if (liveMedia) {
      sendMediaControl("prev");
      return;
    }
    if (elapsedSec > 5) {
      setElapsedSec(0);
      return;
    }
    setTrackIndex((prev) => (prev - 1 + SAMPLE_PLAYLIST.length) % SAMPLE_PLAYLIST.length);
    setElapsedSec(0);
  };

  const handlePlayPause = () => {
    if (liveMedia) {
      sendMediaControl("play_pause");
      return;
    }

    // No live SMTC metadata yet — try resuming any paused session, launching an installed
    // music app, or playing a local audio file from the user's Music folder.
    void invoke<string>("play_fallback_media")
      .then((outcome) => {
        if (outcome === "none") {
          setPlayHint("No audio found — open a music app");
          window.setTimeout(() => setPlayHint(null), 2200);
          return;
        }
        window.setTimeout(() => {
          void invoke<MediaStatus | null>("get_media_status")
            .then((status) => {
              if (status) setLiveMedia(status);
            })
            .catch(() => {});
        }, 450);
      })
      .catch(() => {
        // Plain browser preview outside Tauri: keep demo toggle.
        setIsPlaying((prev) => !prev);
      });
  };

  const handleNext = () => {
    if (liveMedia) {
      sendMediaControl("next");
      return;
    }
    setTrackIndex((prev) =>
      isShuffle
        ? (prev + 1 + Math.floor(Math.random() * (SAMPLE_PLAYLIST.length - 1))) %
          SAMPLE_PLAYLIST.length
        : (prev + 1) % SAMPLE_PLAYLIST.length
    );
    setElapsedSec(0);
  };

  const handleSeek = (event: MouseEvent<HTMLButtonElement>) => {
    if (liveMedia) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setElapsedSec(Math.round(ratio * track.durationSec));
  };

  if (shouldShowEmbed && embedUrl) {
    return (
      <WidgetShape
        shape={shape}
        organicVariant="pebble"
        className="media-widget"
        contentClassName="media-organic-content"
        ariaLabel={`${meta.label} player`}
      >
        <div className="media-platform-bar">
          <span className="media-platform-badge">{meta.shortLabel}</span>
          <button
            type="button"
            className="media-open-btn"
            onClick={handleOpenPlatform}
            title={`Open ${meta.label}`}
          >
            <span>Open</span>
            <ExternalLink size={11} strokeWidth={2.2} />
          </button>
        </div>

        <iframe
          className="media-embed-frame"
          src={embedUrl}
          height={music.provider === "spotify" ? 152 : 124}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          title={`${meta.label} embedded player`}
        />
      </WidgetShape>
    );
  }

  const displayTitle = liveMedia ? liveMedia.title : track.title;
  const displayArtist = playHint
    ? playHint
    : liveMedia
    ? [liveMedia.artist, liveMedia.source_app].filter(Boolean).join(" • ")
    : hasLinkedPlatform && !hasConfiguredUrl
    ? `${meta.label} linked • Playing system audio`
    : track.artist;
  const displayPlaying = liveMedia ? liveMedia.is_playing : isPlaying;
  const displayPos = liveMedia ? liveDisplayPos : elapsedSec;
  const displayDur = liveMedia ? liveMedia.duration_secs : track.durationSec;
  const progressPercent =
    displayDur > 0 ? Math.min(100, (displayPos / displayDur) * 100) : 0;

  const artworkSrc =
    liveMedia?.thumbnail_base64 && liveMedia.thumbnail_base64 !== failedArtSrc
      ? liveMedia.thumbnail_base64
      : null;

  return (
    <WidgetShape
      shape={shape}
      organicVariant="pebble"
      className="media-widget"
      contentClassName="media-organic-content"
      ariaLabel="Media player"
    >
      {hasLinkedPlatform && (
        <div className="media-platform-bar">
          <span className="media-platform-badge">{meta.shortLabel}</span>
          <button
            type="button"
            className="media-open-btn"
            onClick={handleOpenPlatform}
            title={`Open ${meta.label}`}
          >
            <span>Open</span>
            <ExternalLink size={11} strokeWidth={2.2} />
          </button>
        </div>
      )}

      <div className="media-top">
        <div
          className="media-art"
          style={{
            background: liveMedia
              ? "linear-gradient(135deg, #4b9c75 0%, #528bc4 100%)"
              : track.artGradient,
          }}
          aria-hidden="true"
        >
          <Disc3 size={24} strokeWidth={1.8} />
          {artworkSrc && (
            <img
              key={artworkSrc}
              src={artworkSrc}
              alt=""
              className={`media-art-img${loadedArtSrc === artworkSrc ? " is-loaded" : ""}`}
              onLoad={() => setLoadedArtSrc(artworkSrc)}
              onError={() => setFailedArtSrc(artworkSrc)}
            />
          )}
        </div>
        <div className="media-meta">
          <p className="media-track" title={displayTitle}>
            {displayTitle}
          </p>
          <p className="media-artist" title={displayArtist}>
            {displayArtist}
          </p>
        </div>
        <div
          className={`media-wave${displayPlaying ? " is-playing" : ""}`}
          aria-hidden="true"
        >
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>

      <div className="media-progress-group">
        <button
          type="button"
          className="media-progress-bar"
          onClick={handleSeek}
          aria-label={`Track progress (${formatTime(displayPos)} of ${formatTime(displayDur)})`}
          style={{ cursor: liveMedia ? "default" : "pointer" }}
        >
          <div
            className="media-progress-fill"
            style={{ width: `${progressPercent}%` }}
          />
        </button>
        <div className="media-timestamps">
          <span>{formatTime(displayPos)}</span>
          <span>{displayDur > 0 ? formatTime(displayDur) : "--:--"}</span>
        </div>
      </div>

      <div className="media-controls">
        <button
          type="button"
          className={`media-btn${isShuffle && !liveMedia ? " is-active" : ""}`}
          onClick={() => setIsShuffle((prev) => !prev)}
          aria-label="Toggle shuffle"
          aria-pressed={isShuffle}
          disabled={Boolean(liveMedia)}
          style={{ opacity: liveMedia ? 0.35 : 1 }}
        >
          <Shuffle size={15} strokeWidth={2} />
        </button>

        <button
          type="button"
          className="media-btn"
          onClick={handlePrev}
          aria-label="Previous track"
        >
          <SkipBack size={16} strokeWidth={2} />
        </button>

        <button
          type="button"
          className="media-btn media-btn--play"
          onClick={handlePlayPause}
          aria-label={displayPlaying ? "Pause" : "Play"}
          aria-pressed={displayPlaying}
        >
          {displayPlaying ? (
            <Pause size={18} strokeWidth={2.2} fill="currentColor" />
          ) : (
            <Play size={18} strokeWidth={2.2} fill="currentColor" style={{ marginLeft: 2 }} />
          )}
        </button>

        <button
          type="button"
          className="media-btn"
          onClick={handleNext}
          aria-label="Next track"
        >
          <SkipForward size={16} strokeWidth={2} />
        </button>

        <button
          type="button"
          className={`media-btn${isRepeat && !liveMedia ? " is-active" : ""}`}
          onClick={() => setIsRepeat((prev) => !prev)}
          aria-label="Toggle repeat"
          aria-pressed={isRepeat}
          disabled={Boolean(liveMedia)}
          style={{ opacity: liveMedia ? 0.35 : 1 }}
        >
          <Repeat size={15} strokeWidth={2} />
        </button>
      </div>
    </WidgetShape>
  );
}
