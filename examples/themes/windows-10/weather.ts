import { useEffect, useState } from "quickzsh";

interface Forecast {
  temperature: string;
  symbol: string;
  days: { name: string; symbol: string; high: string; low: string }[];
}

let latest: Forecast = { temperature: "--°", symbol: "cloud.sun.fill", days: [] };

function weatherSymbol(code: number, isDay: boolean): string {
  if (code <= 1) return isDay ? "sun.max.fill" : "moon.stars.fill";
  if (code === 2) return isDay ? "cloud.sun.fill" : "cloud.moon.fill";
  if (code === 45 || code === 48) return "cloud.fog.fill";
  if (code >= 95) return "cloud.bolt.rain.fill";
  if (code >= 85 || (code >= 71 && code <= 77)) return "cloud.snow.fill";
  if (code >= 51) return "cloud.rain.fill";
  return "cloud.fill";
}

export function useWeather({ latitude, longitude }: { latitude: number; longitude: number }): Forecast {
  const [forecast, setForecast] = useState(latest);
  useEffect(() => {
    const load = async () => {
      const response = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=6&timezone=auto`,
      );
      if (!response.ok) return;
      const { current, daily } = await response.json();
      latest = {
        temperature: `${Math.round(current.temperature_2m)}°`,
        symbol: weatherSymbol(current.weather_code, current.is_day === 1),
        days: daily.time.map((date: string, index: number) => ({
          name: index === 0 ? "Today" : new Date(`${date}T12:00`).toLocaleDateString("en-US", { weekday: "long" }),
          symbol: weatherSymbol(daily.weather_code[index], true),
          high: `${Math.round(daily.temperature_2m_max[index])}°`,
          low: `${Math.round(daily.temperature_2m_min[index])}°`,
        })),
      };
      setForecast(latest);
    };
    load().catch(() => {});
  }, [latitude, longitude]);
  return forecast;
}
