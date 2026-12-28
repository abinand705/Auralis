import type { MusicProvider, MusicSettings } from "./settings";
import type { ResolvedTheme } from "../types/shell";

export interface MusicPlatformMeta {
  id: MusicProvider;
  label: string;
  shortLabel: string;
  defaultLaunchUri: string;
  placeholder: string;
  helper: string;
}

export const MUSIC_PLATFORMS: MusicPlatformMeta[] = [
  {
    id: "system",
    label: "System Default",
    shortLabel: "System",
    defaultLaunchUri: "",
    placeholder: "",
    helper: "Automatically displays and controls whichever audio app is playing on Windows.",
  },
  {
    id: "spotify",
    label: "Spotify",
    shortLabel: "Spotify",
    defaultLaunchUri: "spotify:",
    placeholder: "https://open.spotify.com/playlist/... or spotify:playlist:...",
    helper: "Paste a Spotify track, album, or playlist URL/URI to embed. Leave blank to fall back to Windows playback.",
  },
  {
    id: "soundcloud",
    label: "SoundCloud",
    shortLabel: "SoundCloud",
    defaultLaunchUri: "https://soundcloud.com/",
    placeholder: "https://soundcloud.com/artist/track-or-set",
    helper: "Paste a SoundCloud track or playlist URL to embed. Leave blank to fall back to Windows playback.",
  },
  {
    id: "youtube_music",
    label: "YouTube Music",
    shortLabel: "YT Music",
    defaultLaunchUri: "https://music.youtube.com/",
    placeholder: "https://music.youtube.com/playlist?list=...",
    helper: "Paste a YouTube Music link for quick launch. Leave blank to fall back to Windows playback.",
  },
];

export function getMusicPlatformMeta(provider: MusicProvider): MusicPlatformMeta {
  return MUSIC_PLATFORMS.find((p) => p.id === provider) ?? MUSIC_PLATFORMS[0];
}

export function getConfiguredMusicUrl(music: MusicSettings): string {
  switch (music.provider) {
    case "spotify":
      return music.spotifyPlaylistOrUrl.trim();
    case "soundcloud":
      return music.soundcloudUrl.trim();
    case "youtube_music":
      return music.youtubeMusicUrl.trim();
    default:
      return "";
  }
}

export function getMusicLaunchUri(music: MusicSettings): string {
  const configured = getConfiguredMusicUrl(music);
  if (
    configured &&
    (configured.startsWith("spotify:") ||
      configured.startsWith("https://open.spotify.com/") ||
      configured.startsWith("https://soundcloud.com/") ||
      configured.startsWith("https://music.youtube.com/"))
  ) {
    return configured;
  }
  return getMusicPlatformMeta(music.provider).defaultLaunchUri;
}

export function toSpotifyEmbedUrl(raw: string, theme: ResolvedTheme): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let kind: string | null = null;
  let id: string | null = null;

  const uriMatch = trimmed.match(/^spotify:(track|album|playlist|episode|show):([A-Za-z0-9]+)/i);
  if (uriMatch) {
    kind = uriMatch[1].toLowerCase();
    id = uriMatch[2];
  } else {
    const urlMatch = trimmed.match(
      /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/i
    );
    if (urlMatch) {
      kind = urlMatch[1].toLowerCase();
      id = urlMatch[2];
    }
  }

  if (!kind || !id) return null;
  const spotifyTheme = theme === "dark" ? "0" : "1";
  return `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=${spotifyTheme}`;
}

export function toSoundCloudEmbedUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://soundcloud.com/")) return null;
  const encoded = encodeURIComponent(trimmed);
  return `https://w.soundcloud.com/player/?url=${encoded}&color=%233c9b5d&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=false`;
}
