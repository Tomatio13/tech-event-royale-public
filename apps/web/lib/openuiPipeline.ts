import { isLikelyValidOpenUi, normalizeOpenUiResponse } from "./openuiValidation";

export type PlannerGenerate = (prompt: string) => Promise<string | null>;

/**
 * Planner 再生成時に Insight のテキストを何文字まで渡すか。
 * route.ts と同じ値を参照する（OPENUI_REGEN_SLICE 環境変数）。
 */
const REGEN_TEXT_SLICE = Number(process.env.OPENUI_REGEN_SLICE ?? 800);

type DetectConflictPair = {
  overlap_minutes?: number;
  venue?: { relation?: string; note?: string };
  event_a?: {
    title?: string;
    started_at?: string;
    place?: string;
    fill?: { accepted?: number; limit?: number | null };
  };
  event_b?: {
    title?: string;
    started_at?: string;
    place?: string;
    fill?: { accepted?: number; limit?: number | null };
  };
};

type DetectConflictPayload = {
  pair_count?: number;
  total_pair_count?: number;
  event_count?: number;
  notable_count?: number;
  truncated?: boolean;
  max_pairs?: number;
  note?: string;
  pairs?: DetectConflictPair[];
};

function isDetectConflictPayload(value: unknown): value is DetectConflictPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Record<string, unknown>;
  return Array.isArray(payload.pairs) && typeof payload.event_count === "number";
}

function parseDetectConflictPayload(text: string): DetectConflictPayload | null {
  try {
    const parsed = JSON.parse(text);
    return isDetectConflictPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function formatFill(fill?: { accepted?: number; limit?: number | null }): string {
  const accepted = fill?.accepted ?? 0;
  const limit = fill?.limit;
  return limit ? `${accepted}/${limit}` : `${accepted}名`;
}

function formatEventTitle(event?: DetectConflictPair["event_a"]): string {
  return event?.title ?? "不明";
}

function formatEventDetail(event?: DetectConflictPair["event_a"]): string {
  const startedAt = event?.started_at?.slice(0, 16) ?? "?";
  const place = event?.place ?? "会場不明";
  const fill = formatFill(event?.fill);
  return `${startedAt} | ${place} | ${fill}`;
}

function buildDetectConflictOpenUi(payload: DetectConflictPayload): string {
  const pairs = payload.pairs ?? [];
  const totalPairCount = payload.total_pair_count ?? payload.pair_count ?? pairs.length;
  const visiblePairCount = payload.pair_count ?? pairs.length;
  const eventCount = payload.event_count ?? 0;
  const notableCount = payload.notable_count ?? 0;
  const note = payload.note ?? "材料を並べただけです。どちらに参加するかは参加者ご自身でご判断ください。";
  const title = payload.truncated
    ? `検出された重複ペア（上位${visiblePairCount}件）`
    : "検出された重複ペア";

  const overlapData = JSON.stringify(pairs.map((pair) => pair.overlap_minutes ?? 0));
  const eventATitleData = JSON.stringify(pairs.map((pair) => formatEventTitle(pair.event_a)));
  const eventADetailData = JSON.stringify(pairs.map((pair) => formatEventDetail(pair.event_a)));
  const eventBTitleData = JSON.stringify(pairs.map((pair) => formatEventTitle(pair.event_b)));
  const eventBDetailData = JSON.stringify(pairs.map((pair) => formatEventDetail(pair.event_b)));
  const venueData = JSON.stringify(
    pairs.map((pair) => `${pair.venue?.relation ?? "unknown"} | ${pair.venue?.note ?? "会場不明"}`),
  );

  return [
    'root = Stack([summaryCard, kpiStack, conflictCard, noteCard], "column", "m")',
    `summaryCard = Card([CardHeader("Tech Event Royale - 競合検出", "detect-conflict の実行結果をそのまま可視化")])`,
    'kpiStack = Stack([eventCountCard, pairCountCard, notableCountCard], "row", "m", "center", "start", true)',
    `eventCountCard = Card([TextContent("総イベント数", "small"), TextContent(${JSON.stringify(String(eventCount))}, "large-heavy")])`,
    `pairCountCard = Card([TextContent("重複ペア数", "small"), TextContent(${JSON.stringify(String(totalPairCount))}, "large-heavy")])`,
    `notableCountCard = Card([TextContent("要注意件数", "small"), TextContent(${JSON.stringify(String(notableCount))}, "large-heavy")])`,
    `conflictCard = Card([CardHeader(${JSON.stringify(title)}), conflictTable])`,
    `conflictTable = Table([Col("重なり時間（分）", ${overlapData}, "number"), Col("イベントA", ${eventATitleData}), Col("A詳細", ${eventADetailData}), Col("イベントB", ${eventBTitleData}), Col("B詳細", ${eventBDetailData}), Col("会場関係", ${venueData})])`,
    `noteCard = Card([CardHeader("注記"), MarkDownRenderer(${JSON.stringify(note)}, "clear")])`,
  ].join("\n");
}

// ============================================================
// event-day-plan: イベント×天気 を1枚に並べる
// ============================================================
type EventDayPlanWeather = {
  date?: string;
  location?: string;
  description?: string;
  icon?: string;
  temp_min?: number;
  temp_max?: number;
  pop?: number;
};

type EventDayPlanEvent = {
  title?: string;
  started_at?: string;
  place?: string;
  address?: string;
  area?: string;
  accepted?: number;
  limit?: number | null;
  lat?: number | null;
  lon?: number | null;
  url?: string;
};

type EventDayPlanPayload = {
  area?: string;
  period?: string;
  weather?: EventDayPlanWeather[];
  events?: EventDayPlanEvent[];
  event_count?: number;
  weather_count?: number;
  geocoded_count?: number;
  note?: string;
};

function isEventDayPlanPayload(value: unknown): value is EventDayPlanPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Record<string, unknown>;
  // events 配列があり、かつ event_count または weather が存在する場合に受理
  return Array.isArray(payload.events) && Array.isArray(payload.weather ?? []);
}

function parseEventDayPlanPayload(text: string): EventDayPlanPayload | null {
  try {
    const parsed = JSON.parse(text);
    return isEventDayPlanPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function formatEventFill(event?: EventDayPlanEvent): string {
  const accepted = event?.accepted ?? 0;
  const limit = event?.limit;
  return limit ? `${accepted}/${limit}` : `${accepted}名`;
}

function formatEventTime(startedAt?: string): string {
  if (!startedAt) return "?";
  // 2026-07-08T19:00:00+09:00 → 07-08 19:00
  return startedAt.slice(5, 16).replace("T", " ");
}

function buildEventDayPlanOpenUi(payload: EventDayPlanPayload): string {
  const area = payload.area ?? "?";
  const period = payload.period ?? "";
  const weather = payload.weather ?? [];
  const events = payload.events ?? [];
  const eventCount = payload.event_count ?? events.length;
  const weatherCount = payload.weather_count ?? weather.length;
  const geocodedCount = payload.geocoded_count ?? 0;
  const note =
    payload.note ??
    "材料を並べただけです。天気はエリア単位で1回だけ取得しています。";
  const subtitle = `${area} ${period}`.trim();

  // 天気カード: 日付ごとに1つの WeatherCard（EventMap と並べるため row で横並び）
  // 文字列リテラルは二重引用符厳守（library.tsx:113-116 の制約）
  const weatherCards = weather.map((w) => {
    const date = w.date ?? "?";
    const desc = w.description ?? "?";
    const icon = w.icon ?? "";
    const tMin = String(w.temp_min ?? "?");
    const tMax = String(w.temp_max ?? "?");
    const pop = String(w.pop ?? 0);
    return `weatherCard_${date} = WeatherCard(area=${JSON.stringify(area)}, date=${JSON.stringify(date)}, description=${JSON.stringify(desc)}, icon=${JSON.stringify(icon)}, tempMin=${tMin}, tempMax=${tMax}, pop=${pop})`;
  });

  // EventMap に渡すイベント配列（lat/lon があるもののみ）
  const mapEvents = events
    .filter((e) => typeof e.lat === "number" && typeof e.lon === "number")
    .map((e) => ({
      title: e.title ?? "不明",
      place: e.place ?? "会場不明",
      lat: e.lat as number,
      lng: e.lon as number,
      startedAt: formatEventTime(e.started_at),
      url: e.url ?? "",
      fill: formatEventFill(e),
    }));

  // イベント一覧テーブル（地図に出ないものも含む全件）
  const eventTitleData = JSON.stringify(events.map((e) => e.title ?? "不明"));
  const eventDetailData = JSON.stringify(
    events.map(
      (e) =>
        `${formatEventTime(e.started_at)} | ${e.place ?? "会場不明"} | ${formatEventFill(e)}`,
    ),
  );

  const weatherStack =
    weatherCards.length > 0
      ? `weatherStack = Stack([${weatherCards.join(", ")}], "row", "m", "start", "start", true)`
      : `weatherStack = Card([CardHeader("天気"), TextContent("天気データを取得できませんでした", "small")])`;

  const eventMapDsl =
    mapEvents.length > 0
      ? `eventMap = EventMap(title=${JSON.stringify(`${area} のイベント地図`)}, events=${JSON.stringify(mapEvents)})`
      : `eventMap = Card([CardHeader("イベント地図"), TextContent("座標が取得できたイベントがありません。一覧テーブルで確認してください。", "small")])`;

  const eventsTableDsl =
    events.length > 0
      ? `eventsTable = Table([Col("イベント名", ${eventTitleData}), Col("日時・会場・申込", ${eventDetailData})])`
      : `eventsTable = TextContent("対象イベントが見つかりませんでした。", "small")`;

  return [
    'root = Stack([summaryCard, weatherStack, eventMap, eventsListCard, kpiStack, noteCard], "column", "m")',
    `summaryCard = Card([CardHeader("Tech Event Royale - イベント×天気", ${JSON.stringify(subtitle)})])`,
    weatherStack,
    eventMapDsl,
    `eventsListCard = Card([CardHeader("イベント一覧"), eventsTable])`,
    eventsTableDsl,
    `kpiStack = Stack([eventCountCard, weatherCountCard, geocodedCard], "row", "m", "center", "start", true)`,
    `eventCountCard = Card([TextContent("イベント数", "small"), TextContent(${JSON.stringify(String(eventCount))}, "large-heavy")])`,
    `weatherCountCard = Card([TextContent("天気日数", "small"), TextContent(${JSON.stringify(String(weatherCount))}, "large-heavy")])`,
    `geocodedCard = Card([TextContent("地図表示", "small"), TextContent(${JSON.stringify(`${geocodedCount}/${eventCount}`)}, "large-heavy")])`,
    `noteCard = Card([CardHeader("注記"), MarkDownRenderer(${JSON.stringify(note)}, "clear")])`,
  ].join("\n");
}

export async function resolveOpenUiResponse(params: {
  lastUser: string;
  text: string;
  generateOpenUiWithPlanner: PlannerGenerate;
}): Promise<string> {
  const { lastUser, generateOpenUiWithPlanner } = params;
  let { text } = params;
  const detectConflictPayload = parseDetectConflictPayload(text);

  if (detectConflictPayload) {
    return buildDetectConflictOpenUi(detectConflictPayload);
  }

  const eventDayPlanPayload = parseEventDayPlanPayload(text);
  if (eventDayPlanPayload) {
    return buildEventDayPlanOpenUi(eventDayPlanPayload);
  }

  const validBeforeRegen = isLikelyValidOpenUi(text);

  if (!validBeforeRegen) {
    const sliced = text.slice(0, REGEN_TEXT_SLICE);
    const generated = await generateOpenUiWithPlanner(
      `ユーザーの要望: "${lastUser}"\n参考となる分析テキスト: ${sliced}\n\nこれを openui-lang（位置引数のみ・root = Stack([...]) で開始）で出力してください。named argument の title= / children= / columns= / label= / data= は使わないこと。マークダウン表や JSX タグは使わないこと。読み取り専用 UI にし、Form / Input / Select / DatePicker / Slider / CheckBoxGroup / RadioGroup / SwitchGroup / Button / Buttons は使わないこと。`,
    );
    if (generated && isLikelyValidOpenUi(generated)) {
      text = generated;
    } else if (generated) {
      const repaired = await generateOpenUiWithPlanner(
        `次の openui-lang は壊れています。意味を保ったまま、正しい openui-lang に修復してください。\n\n要件:\n- 1行目は必ず root = Stack([...])\n- 位置引数のみを使う\n- named argument の key=value は禁止\n- Card の見出しは CardHeader を使う\n- Table は Table([Col("列名", data)]) 形式にする\n- 読み取り専用 UI にする\n- Form / Input / Select / DatePicker / Slider / CheckBoxGroup / RadioGroup / SwitchGroup / Button / Buttons は使わない\n- コード以外は一切返さない\n\n対象:\n${generated.slice(0, 4000)}`,
      );
      if (repaired && isLikelyValidOpenUi(repaired)) {
        text = repaired;
      }
    }
  }

  return normalizeOpenUiResponse(text);
}
