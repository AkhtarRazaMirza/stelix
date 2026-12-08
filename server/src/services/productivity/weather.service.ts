import { env } from "../../env.js";

export interface WeatherForecastDay {
  date: string;
  label: string;
  tempMin: number;
  tempMax: number;
  condition: string;
  icon: string;
}

export interface WeatherSnapshot {
  configured: true;
  location: string;
  country: string;
  unit: "metric" | "imperial";
  temp: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  condition: string;
  description: string;
  icon: string;
  cachedAt: string;
  forecast: WeatherForecastDay[];
}

export type WeatherResult =
  | WeatherSnapshot
  | {
      configured: false;
      message: string;
    }
  | {
      configured: true;
      error: string;
    };

interface CacheEntry {
  data: WeatherSnapshot;
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_WEATHER_CACHE_SIZE = 500;
const weatherCache = new Map<string, CacheEntry>();

function pruneWeatherCache() {
  const now = Date.now();
  for (const [key, entry] of weatherCache.entries()) {
    if (entry.expiresAt <= now) {
      weatherCache.delete(key);
    }
  }
  if (weatherCache.size > MAX_WEATHER_CACHE_SIZE) {
    const firstKey = weatherCache.keys().next().value;
    if (firstKey !== undefined) weatherCache.delete(firstKey);
  }
}

export class WeatherService {
  clearCache(): void {
    weatherCache.clear();
  }

  async getWeather(params: {
    city?: string;
    lat?: number;
    lon?: number;
    unit?: "metric" | "imperial";
  }): Promise<WeatherResult> {
    const apiKey = env.OWM_API_KEY?.trim();
    if (!apiKey) {
      return {
        configured: false,
        message:
          "OpenWeatherMap API key (OWM_API_KEY) is not configured on the server.",
      };
    }

    const unit = params.unit === "imperial" ? "imperial" : "metric";
    const hasCoords =
      typeof params.lat === "number" &&
      Number.isFinite(params.lat) &&
      typeof params.lon === "number" &&
      Number.isFinite(params.lon);

    const city = (params.city ?? "Mumbai").trim() || "Mumbai";
    const cacheKey = hasCoords
      ? `coords:${params.lat!.toFixed(2)},${params.lon!.toFixed(2)}:${unit}`
      : `city:${city.toLowerCase()}:${unit}`;

    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const query = hasCoords
      ? `lat=${encodeURIComponent(String(params.lat))}&lon=${encodeURIComponent(
          String(params.lon)
        )}&units=${unit}&appid=${encodeURIComponent(apiKey)}`
      : `q=${encodeURIComponent(city)}&units=${unit}&appid=${encodeURIComponent(
          apiKey
        )}`;

    try {
      const [currentRes, forecastRes] = await Promise.all([
        fetch(`https://api.openweathermap.org/data/2.5/weather?${query}`, {
          signal: AbortSignal.timeout(8000),
        }),
        fetch(`https://api.openweathermap.org/data/2.5/forecast?${query}`, {
          signal: AbortSignal.timeout(8000),
        }),
      ]);

      if (currentRes.status === 404) {
        return {
          configured: true,
          error: `Location "${city}" was not found.`,
        };
      }
      if (currentRes.status === 401) {
        return {
          configured: true,
          error: "OpenWeatherMap rejected the configured API key.",
        };
      }
      if (currentRes.status === 429) {
        return {
          configured: true,
          error: "OpenWeatherMap rate limit reached. Please retry shortly.",
        };
      }
      if (!currentRes.ok) {
        return {
          configured: true,
          error: `Weather service returned HTTP ${currentRes.status}.`,
        };
      }

      const currentJson = (await currentRes.json()) as {
        name: string;
        sys?: { country?: string };
        main: { temp: number; feels_like: number; humidity: number };
        wind?: { speed?: number };
        weather?: Array<{ main: string; description: string; icon: string }>;
      };

      const dailyMap = new Map<
        string,
        { mins: number[]; maxs: number[]; condition: string; icon: string }
      >();

      if (forecastRes.ok) {
        const forecastJson = (await forecastRes.json()) as {
          list?: Array<{
            dt_txt: string;
            main: { temp_min: number; temp_max: number };
            weather?: Array<{ main: string; icon: string }>;
          }>;
        };
        for (const item of forecastJson.list ?? []) {
          const day = item.dt_txt.slice(0, 10);
          const entry = dailyMap.get(day) ?? {
            mins: [],
            maxs: [],
            condition: item.weather?.[0]?.main ?? "Clear",
            icon: item.weather?.[0]?.icon ?? "01d",
          };
          entry.mins.push(item.main.temp_min);
          entry.maxs.push(item.main.temp_max);
          if (item.dt_txt.includes("12:00:00") && item.weather?.[0]) {
            entry.condition = item.weather[0].main;
            entry.icon = item.weather[0].icon;
          }
          dailyMap.set(day, entry);
        }
      }

      const forecast: WeatherForecastDay[] = Array.from(dailyMap.entries())
        .slice(0, 5)
        .map(([date, info]) => ({
          date,
          label: new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
          }),
          tempMin: Math.round(Math.min(...info.mins)),
          tempMax: Math.round(Math.max(...info.maxs)),
          condition: info.condition,
          icon: info.icon,
        }));

      const snapshot: WeatherSnapshot = {
        configured: true,
        location: currentJson.name || city,
        country: currentJson.sys?.country ?? "",
        unit,
        temp: Math.round(currentJson.main.temp),
        feelsLike: Math.round(currentJson.main.feels_like),
        humidity: currentJson.main.humidity,
        windSpeed: Math.round(currentJson.wind?.speed ?? 0),
        condition: currentJson.weather?.[0]?.main ?? "Clear",
        description: currentJson.weather?.[0]?.description ?? "",
        icon: currentJson.weather?.[0]?.icon ?? "01d",
        cachedAt: new Date().toISOString(),
        forecast,
      };

      pruneWeatherCache();
      weatherCache.set(cacheKey, {
        data: snapshot,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return snapshot;
    } catch {
      return {
        configured: true,
        error: "Unable to reach weather service right now.",
      };
    }
  }
}
