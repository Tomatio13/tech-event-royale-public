"use client";

/**
 * 天気カードコンポーネント。
 *
 * event-day-plan Skill の結果（エリア×日の天気サマリ）を1枚のカードで表示。
 * OpenWeather の icon コード（例: "01d", "10d"）から絵文字/ラベルに変換して表示。
 * 天気はエリア単位で1回だけ取得したもの（イベントごとに天気は変わらないため）。
 */

type WeatherCardProps = {
  area?: string;
  date?: string;
  description?: string;
  /** OpenWeather icon コード（例: 01d, 10d, 09d）。絵文字選択に使う */
  icon?: string;
  tempMin?: number | string;
  tempMax?: number | string;
  /** 降水確率 0-100 */
  pop?: number | string;
};

/**
 * OpenWeather icon コード → 表示用絵文字のマッピング。
 * コード仕様: https://openweathermap.org/weather-conditions
 */
const ICON_TO_EMOJI: Record<string, string> = {
  "01": "☀️", // clear sky
  "02": "🌤️", // few clouds
  "03": "☁️", // scattered clouds
  "04": "☁️", // broken clouds
  "09": "🌧️", // shower rain
  "10": "🌦️", // rain
  "11": "⛈️", // thunderstorm
  "13": "❄️", // snow
  "50": "🌫️", // mist
};

function iconToEmoji(icon?: string): string {
  if (!icon || icon.length < 2) return "🌡️";
  return ICON_TO_EMOJI[icon.slice(0, 2)] ?? "🌡️";
}

export function WeatherCard({
  area,
  date,
  description,
  icon,
  tempMin,
  tempMax,
  pop,
}: WeatherCardProps) {
  const popNum = typeof pop === "number" ? pop : Number(pop ?? 0);
  const isRainy = popNum >= 30;
  const emoji = iconToEmoji(icon);

  return (
    <div className="flex min-w-[140px] flex-col gap-1 rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{date ?? "?"}</span>
        <span className="text-2xl leading-none" aria-hidden>
          {emoji}
        </span>
      </div>
      <p className="text-sm font-semibold text-slate-800">
        {description ?? "天気不明"}
      </p>
      <p className="text-xs text-slate-500">{area ?? ""}</p>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="text-lg font-bold text-rose-500">
          {tempMax ?? "?"}
        </span>
        <span className="text-xs text-slate-400">/</span>
        <span className="text-sm font-medium text-sky-500">
          {tempMin ?? "?"}
        </span>
        <span className="text-xs text-slate-400">°C</span>
      </div>
      <div className="flex items-center gap-1">
        <span className="text-xs" aria-hidden>
          💧
        </span>
        <span
          className={`text-xs font-medium ${
            isRainy ? "text-sky-600" : "text-slate-400"
          }`}
        >
          {popNum}%
        </span>
      </div>
    </div>
  );
}
