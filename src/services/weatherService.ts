export type WeatherCondition =
  | "sunny"
  | "partly-cloudy"
  | "cloudy"
  | "rain"
  | "storm"
  | "fog";

export interface ForecastDay {
  day: string;
  condition: WeatherCondition;
  highC: number;
  lowC: number;
}

export interface WeatherData {
  location: string;
  temperatureC: number;
  condition: WeatherCondition;
  conditionLabel: string;
  humidityPercent: number;
  windKmh: number;
  forecast: ForecastDay[];
  source?: "live" | "cache" | "mock";
}

interface WeatherCacheEntry {
  timestamp: number;
  locationKey: string;
  data: WeatherData;
}

const WEATHER_CACHE_KEY = "auralis:weather-cache";
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export const DEFAULT_COORDS = {
  latitude: 11.6854,
  longitude: 76.132,
  location: "Wayanad, KL",
};

export const MOCK_WEATHER: WeatherData = {
  location: "Wayanad, KL",
  temperatureC: 24,
  condition: "partly-cloudy",
  conditionLabel: "Partly Cloudy",
  humidityPercent: 68,
  windKmh: 11,
  forecast: [
    { day: "Sat", condition: "partly-cloudy", highC: 26, lowC: 17 },
    { day: "Sun", condition: "rain", highC: 23, lowC: 16 },
    { day: "Mon", condition: "sunny", highC: 27, lowC: 16 },
  ],
  source: "mock",
};

export interface WeatherCoords {
  latitude: number;
  longitude: number;
}

function normalizeLocationKey(location: string, coords?: WeatherCoords): string {
  if (coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)) {
    return `${coords.latitude.toFixed(3)},${coords.longitude.toFixed(3)}`;
  }
  return location.trim().toLowerCase() || DEFAULT_COORDS.location.toLowerCase();
}

function readCache(locationKey: string): WeatherCacheEntry | null {
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherCacheEntry;
    if (
      typeof parsed?.timestamp === "number" &&
      parsed?.data &&
      Array.isArray(parsed.data.forecast) &&
      (!parsed.locationKey || parsed.locationKey === locationKey)
    ) {
      return parsed;
    }
  } catch {
    // Ignore corrupted cache entries.
  }
  return null;
}

function writeCache(locationKey: string, data: WeatherData): void {
  try {
    const entry: WeatherCacheEntry = {
      timestamp: Date.now(),
      locationKey,
      data,
    };
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors.
  }
}

async function resolveCoordsForLocation(
  locationName: string
): Promise<{ latitude: number; longitude: number; location: string }> {
  const trimmed = locationName.trim();
  if (!trimmed || normalizeLocationKey(trimmed) === normalizeLocationKey(DEFAULT_COORDS.location)) {
    return DEFAULT_COORDS;
  }

  // Query city name (before any comma qualifier like ", KL") via Open-Meteo geocoding.
  const searchQuery = trimmed.split(",")[0]?.trim() || trimmed;
  const geoUrl =
    `https://geocoding-api.open-meteo.com/v1/search` +
    `?name=${encodeURIComponent(searchQuery)}&count=1&language=en&format=json`;

  const response = await fetch(geoUrl);
  if (!response.ok) throw new Error(`Geocoding HTTP ${response.status}`);
  const geoJson = await response.json();
  const first = geoJson?.results?.[0];
  if (!first || typeof first.latitude !== "number" || typeof first.longitude !== "number") {
    throw new Error(`No coordinates found for ${trimmed}`);
  }

  return {
    latitude: first.latitude,
    longitude: first.longitude,
    location: trimmed,
  };
}

function mapWmoCode(code: number): { condition: WeatherCondition; label: string } {
  if (code === 0) return { condition: "sunny", label: "Clear Sky" };
  if (code <= 2) return { condition: "partly-cloudy", label: "Partly Cloudy" };
  if (code === 3) return { condition: "cloudy", label: "Overcast" };
  if (code === 45 || code === 48) return { condition: "fog", label: "Misty" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: "rain", label: "Showers" };
  }
  if (code >= 95) return { condition: "storm", label: "Thunderstorm" };
  return { condition: "partly-cloudy", label: "Mild" };
}

/**
 * Fetches live weather data from Open-Meteo (free, no API key required)
 * with a 30-minute localStorage cache and graceful offline fallback.
 */
export async function getWeather(
  useLive = true,
  locationName = DEFAULT_COORDS.location,
  forceRefresh = false,
  explicitCoords?: WeatherCoords
): Promise<WeatherData> {
  if (!useLive) return { ...MOCK_WEATHER, location: locationName };

  const hasExplicitCoords = Boolean(
    explicitCoords &&
      Number.isFinite(explicitCoords.latitude) &&
      Number.isFinite(explicitCoords.longitude)
  );
  const locationKey = normalizeLocationKey(
    locationName,
    hasExplicitCoords ? explicitCoords : undefined
  );
  const cached = readCache(locationKey);
  if (
    cached &&
    !forceRefresh &&
    Date.now() - cached.timestamp < WEATHER_CACHE_TTL_MS
  ) {
    return { ...cached.data, location: locationName, source: "cache" };
  }

  try {
    const coords = hasExplicitCoords && explicitCoords
      ? {
          latitude: explicitCoords.latitude,
          longitude: explicitCoords.longitude,
          location: locationName,
        }
      : await resolveCoordsForLocation(locationName);
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${coords.latitude}&longitude=${coords.longitude}` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
      `&timezone=auto&forecast_days=4`;

    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const json = await response.json();
    const current = mapWmoCode(Number(json.current.weather_code));
    const dayFormatter = new Intl.DateTimeFormat(undefined, { weekday: "short" });

    const forecast: ForecastDay[] = [1, 2, 3].map((i) => ({
      day: dayFormatter.format(new Date(`${json.daily.time[i]}T12:00:00`)),
      condition: mapWmoCode(Number(json.daily.weather_code[i])).condition,
      highC: Math.round(Number(json.daily.temperature_2m_max[i])),
      lowC: Math.round(Number(json.daily.temperature_2m_min[i])),
    }));

    const liveData: WeatherData = {
      location: coords.location,
      temperatureC: Math.round(Number(json.current.temperature_2m)),
      condition: current.condition,
      conditionLabel: current.label,
      humidityPercent: Math.round(Number(json.current.relative_humidity_2m)),
      windKmh: Math.round(Number(json.current.wind_speed_10m)),
      forecast,
      source: "live",
    };

    writeCache(locationKey, liveData);
    return liveData;
  } catch (error) {
    console.warn("[Auralis Weather] Falling back gracefully:", error);
    if (cached) {
      return { ...cached.data, source: "cache" };
    }
    return { ...MOCK_WEATHER, location: locationName };
  }
}
