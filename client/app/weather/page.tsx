"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  getPreferences,
  getWeather,
  updatePreferences,
} from "@/lib/api/productivity";
import type { WeatherResult } from "@/types/productivity";
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  LocateFixed,
  MapPin,
  Search,
  Snowflake,
  Sun,
  Wind,
} from "lucide-react";
import { toast } from "sonner";

function WeatherGlyph({
  icon,
  className = "h-10 w-10",
}: {
  icon: string;
  className?: string;
}) {
  const code = icon.slice(0, 2);
  if (code === "01") return <Sun className={`${className} text-amber-400`} />;
  if (code === "02")
    return <CloudSun className={`${className} text-amber-300`} />;
  if (code === "03" || code === "04")
    return <Cloud className={`${className} text-foreground/80`} />;
  if (code === "09" || code === "10")
    return <CloudRain className={`${className} text-sky-400`} />;
  if (code === "11")
    return <CloudLightning className={`${className} text-yellow-400`} />;
  if (code === "13")
    return <Snowflake className={`${className} text-cyan-300`} />;
  if (code === "50")
    return <CloudFog className={`${className} text-muted-foreground`} />;
  return <CloudSun className={`${className} text-amber-300`} />;
}

export default function WeatherPage() {
  const [cityInput, setCityInput] = useState("Mumbai");
  const [unit, setUnit] = useState<"metric" | "imperial">("metric");
  const [weather, setWeather] = useState<WeatherResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const loadInitial = useCallback(async () => {
    try {
      setLoadError(null);
      const [prefRes, wRes] = await Promise.all([
        getPreferences(),
        getWeather({}),
      ]);
      const city = prefRes.preferences.weatherCity || "Mumbai";
      const tempUnit = prefRes.preferences.tempUnit || "metric";
      setCityInput(city);
      setUnit(tempUnit);
      setWeather(wRes.weather);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load weather";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadInitial();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadInitial]);

  async function handleCitySearch(e: React.FormEvent) {
    e.preventDefault();
    if (!cityInput.trim()) return;
    setSearching(true);
    try {
      const res = await getWeather({
        city: cityInput.trim(),
        unit,
        persist: true,
      });
      setWeather(res.weather);
      if ("location" in res.weather) {
        setCityInput(res.weather.location);
        toast.success(`Weather updated for ${res.weather.location}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "City lookup failed");
    } finally {
      setSearching(false);
    }
  }

  async function handleUnitChange(nextUnit: "metric" | "imperial") {
    setUnit(nextUnit);
    setSearching(true);
    try {
      await updatePreferences({ tempUnit: nextUnit });
      const res = await getWeather({
        city: cityInput.trim() || "Mumbai",
        unit: nextUnit,
      });
      setWeather(res.weather);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to switch unit");
    } finally {
      setSearching(false);
    }
  }

  function handleGeolocation() {
    if (!navigator.geolocation) {
      toast.error("Browser geolocation is not supported");
      return;
    }
    setSearching(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await getWeather({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            unit,
            persist: true,
          });
          setWeather(res.weather);
          if ("location" in res.weather) {
            setCityInput(res.weather.location);
            toast.success(`Detected ${res.weather.location}`);
          }
        } catch (err) {
          toast.error(
            err instanceof Error ? err.message : "Failed to load weather"
          );
        } finally {
          setSearching(false);
        }
      },
      (geoErr) => {
        setSearching(false);
        toast.error(geoErr.message || "Location access denied");
      }
    );
  }

  const unitLabel = unit === "metric" ? "°C" : "°F";
  const windLabel = unit === "metric" ? "m/s" : "mph";

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Weather Forecast"
          description="Server-proxied OpenWeatherMap conditions with response caching and location detection."
          actions={
            <div
              role="group"
              aria-label="Temperature unit"
              className="inline-flex rounded-xl border border-border bg-card p-1"
            >
              <button
                type="button"
                aria-pressed={unit === "metric"}
                onClick={() => handleUnitChange("metric")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  unit === "metric"
                    ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                    : "border border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                °C Metric
              </button>
              <button
                type="button"
                aria-pressed={unit === "imperial"}
                onClick={() => handleUnitChange("imperial")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  unit === "imperial"
                    ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                    : "border border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                °F Imperial
              </button>
            </div>
          }
        />

        {/* Location Controls */}
        <Card className="p-4">
          <form
            onSubmit={handleCitySearch}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                placeholder="Enter city name (e.g. Mumbai, Bengaluru, London)..."
                aria-label="Search weather city"
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={searching}>
                {searching ? "Loading..." : "Search City"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleGeolocation}
                disabled={searching}
              >
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
                Use GPS
              </Button>
            </div>
          </form>
        </Card>

        {loading ? (
          <LoadingState variant="split" label="Loading weather forecast..." />
        ) : loadError ? (
          <ErrorState
            title="Unable to load weather"
            description={loadError}
            onRetry={loadInitial}
          />
        ) : !weather ? null : weather.configured === false ? (
          <Card className="border-amber-500/30 bg-amber-500/[0.06] p-6">
            <h2 className="text-lg font-semibold text-amber-200">
              OpenWeatherMap API Key Not Configured
            </h2>
            <p className="mt-2 text-sm text-foreground/90">{weather.message}</p>
            <p className="mt-3 text-xs text-muted-foreground">
              Set{" "}
              <code className="rounded bg-surface-recessed px-1.5 py-0.5 font-mono text-amber-200">
                OWM_API_KEY
              </code>{" "}
              in{" "}
              <code className="rounded bg-surface-recessed px-1.5 py-0.5 font-mono text-amber-200">
                server/.env
              </code>{" "}
              to enable live weather telemetry on the server without exposing keys to the browser.
            </p>
          </Card>
        ) : "error" in weather ? (
          <ErrorState
            title="Weather Unavailable"
            description={weather.error}
            kind="integration"
            onRetry={loadInitial}
          />
        ) : (
          <>
            <Card className="p-6">
              <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                <div className="flex items-center gap-5">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-recessed">
                    <WeatherGlyph icon={weather.icon} className="h-12 w-12" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <h2 className="truncate text-2xl font-semibold text-foreground">
                        {weather.location}
                        {weather.country ? `, ${weather.country}` : ""}
                      </h2>
                    </div>
                    <p className="mt-1 text-sm capitalize text-muted-foreground">
                      {weather.description || weather.condition}
                    </p>
                    <Badge variant="outline" className="mt-2">
                      Cached at {new Date(weather.cachedAt).toLocaleTimeString()}
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 md:gap-8">
                  <div>
                    <p className="text-4xl font-semibold tabular-nums text-foreground sm:text-5xl">
                      {Math.round(weather.temp)}
                      {unitLabel}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Feels like {Math.round(weather.feelsLike)}
                      {unitLabel}
                    </p>
                  </div>

                  <div className="space-y-2 border-t border-border pt-3 text-sm text-foreground/90 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                    <div className="flex items-center gap-2">
                      <Droplets className="h-4 w-4 text-sky-400" aria-hidden="true" />
                      <span>Humidity: {weather.humidity}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Wind className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                      <span>
                        Wind: {weather.windSpeed} {windLabel}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            <div>
              <h3 className="mb-3 text-base font-semibold text-foreground">
                5-Day Forecast
              </h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {weather.forecast.map((day) => (
                  <Card key={day.date} className="p-4 text-center">
                    <p className="text-sm font-medium text-foreground/90">
                      {day.label}
                    </p>
                    <div className="my-3 flex justify-center">
                      <WeatherGlyph icon={day.icon} className="h-8 w-8" />
                    </div>
                    <p className="text-sm font-semibold tabular-nums text-foreground">
                      {Math.round(day.tempMax)}
                      {unitLabel}{" "}
                      <span className="font-normal text-muted-foreground">
                        / {Math.round(day.tempMin)}
                        {unitLabel}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {day.condition}
                    </p>
                  </Card>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
