import { useEffect, useRef, useState } from "react";
import type { MediaStatus } from "../types/shell";

const DRIFT_SNAP_THRESHOLD_SECS = 3;

function clampPosition(position: number, duration: number): number {
  const safe = Math.max(0, Math.floor(position));
  return duration > 0 ? Math.min(safe, duration) : safe;
}

/**
 * Smoothly interpolates GSMTC playback position every 1 second while playing.
 * Windows/Spotify often repeat a stale `position_secs` for 5–10s before jumping;
 * we ignore unchanged stale snapshots so the timer never snaps backward, and
 * only re-sync when the track changes, play/pause flips, or a fresh snapshot
 * drifts by >= 3 seconds (e.g., user dragging the seek bar).
 */
export function useMediaPosition(media: MediaStatus | null): number {
  const [displayPos, setDisplayPos] = useState<number>(() =>
    media ? clampPosition(media.position_secs, media.duration_secs) : 0
  );

  const lastTrackKeyRef = useRef<string | null>(
    media ? `${media.title}::${media.artist}` : null
  );
  const lastPlayingRef = useRef<boolean | null>(media ? media.is_playing : null);
  const lastRawPosRef = useRef<number | null>(
    media ? clampPosition(media.position_secs, media.duration_secs) : null
  );
  const displayPosRef = useRef<number>(displayPos);

  useEffect(() => {
    displayPosRef.current = displayPos;
  }, [displayPos]);

  // Smart drift re-sync whenever a new GSMTC poll snapshot arrives.
  useEffect(() => {
    if (!media) {
      lastTrackKeyRef.current = null;
      lastPlayingRef.current = null;
      lastRawPosRef.current = null;
      displayPosRef.current = 0;
      setDisplayPos(0);
      return;
    }

    const nextTrackKey = `${media.title}::${media.artist}`;
    const nextPos = clampPosition(media.position_secs, media.duration_secs);
    const trackChanged = nextTrackKey !== lastTrackKeyRef.current;
    const playStateChanged = media.is_playing !== lastPlayingRef.current;
    const rawPosChanged = nextPos !== lastRawPosRef.current;
    const drifted = Math.abs(nextPos - displayPosRef.current) >= DRIFT_SNAP_THRESHOLD_SECS;

    if (trackChanged || playStateChanged || (rawPosChanged && drifted)) {
      displayPosRef.current = nextPos;
      setDisplayPos(nextPos);
    }

    lastTrackKeyRef.current = nextTrackKey;
    lastPlayingRef.current = media.is_playing;
    lastRawPosRef.current = nextPos;
  }, [media]);

  // Smooth 1-second local tick only while actively playing.
  const isPlaying = media?.is_playing ?? false;
  const durationSecs = media?.duration_secs ?? 0;

  useEffect(() => {
    if (!isPlaying) return;

    const timer = window.setInterval(() => {
      setDisplayPos((prev) => {
        const next = clampPosition(prev + 1, durationSecs);
        displayPosRef.current = next;
        return next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isPlaying, durationSecs]);

  return displayPos;
}
