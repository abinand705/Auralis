import { useEffect, useState } from "react";
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  MapPin,
  Sun,
  type LucideIcon,
} from "lucide-react";
import {
  DEFAULT_COORDS,
  getWeather,
  MOCK_WEATHER,
  type WeatherCondition,
  type WeatherData,
} from "../../services/weatherService";
import { OrganicSurface } from "./OrganicSurface";
import { WidgetShape } from "../WidgetShape";
import type { WidgetShapeId } from "../../utils/settings";

const WEATHER_REFRESH_MS = 30 * 60 * 1000;

const CONDITION_ICONS: Record<WeatherCondition, LucideIcon> = {
  sunny: Sun,
  "partly-cloudy": CloudSun,
  cloudy: Cloud,
  rain: CloudRain,
  storm: CloudLightning,
  fog: CloudFog,
};

export interface WeatherWidgetProps {
  location?: string;
  shape?: WidgetShapeId;
}

export function WeatherWidget({
  location = DEFAULT_COORDS.location,
  shape = "scalloped",
}: WeatherWidgetProps) {
  const [weather, setWeather] = useState<WeatherData>({
    ...MOCK_WEATHER,
    location,
  });

  useEffect(() => {
    let active = true;

    const loadWeather = async () => {
      const data = await getWeather(true, location);
      if (active) setWeather(data);
    };

    void loadWeather();
    const timer = window.setInterval(() => {
      void loadWeather();
    }, WEATHER_REFRESH_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [location]);

  const CurrentIcon = CONDITION_ICONS[weather.condition];

  return (
    <WidgetShape
      shape={shape}
      organicVariant="cloud"
      className="weather-widget"
      contentClassName="weather-organic-content"
      ariaLabel="Weather forecast"
      title={
        weather.source === "live"
          ? "Live Open-Meteo weather"
          : weather.source === "cache"
          ? "Cached Open-Meteo weather (30 min TTL)"
          : "Offline fallback weather"
      }
    >
      <div className="weather-current">
        <div className="weather-temp-group">
          <span className="weather-temp">{weather.temperatureC}°</span>
          <span className="weather-condition">{weather.conditionLabel}</span>
          <span className="weather-location">
            <MapPin size={11} strokeWidth={2.2} aria-hidden="true" />
            {weather.location}
          </span>
        </div>

        <div className="weather-icon-chip" aria-hidden="true">
          <CurrentIcon size={26} strokeWidth={1.85} />
        </div>
      </div>

      <div className="weather-forecast weather-forecast--clouds" aria-label="3-day forecast">
        {weather.forecast.map((day) => {
          const DayIcon = CONDITION_ICONS[day.condition];
          return (
            <OrganicSurface
              key={day.day}
              shape="cloudMini"
              className="forecast-cloud-card"
              contentClassName="forecast-cloud-inner"
            >
              <span className="forecast-day-label">{day.day}</span>
              <DayIcon
                size={14}
                strokeWidth={2}
                className="forecast-day-icon"
                aria-hidden="true"
              />
              <span className="forecast-day-temps">
                {day.highC}°
                <span className="forecast-day-low">{day.lowC}°</span>
              </span>
            </OrganicSurface>
          );
        })}
      </div>
    </WidgetShape>
  );
}
