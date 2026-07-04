// event-day-plan の DSL 変換の単体テスト。
// plan.py が出力する JSON shape を resolveOpenUiResponse に渡し、
// WeatherCard + EventMap を含む OpenUI Lang が生成されることを確認する。
// 実行: npx tsx --test lib/openuiPipelineEventDayPlan.test.mts
import assert from "node:assert";
import { test } from "node:test";

// CommonJS 互換の相対 import（tsx が解決）
import {
  resolveOpenUiResponse,
} from "./openuiPipeline.ts";

// Planner 再生成は呼ばれない想定（payload が有効なら DSL 変換で完結する）
const noopGenerate = async () => null;

test("event-day-plan JSON から WeatherCard + EventMap を含む DSL が生成される", async () => {
  const payload = {
    area: "東京",
    period: "202607",
    weather: [
      {
        date: "2026-07-08",
        location: "Tokyo",
        description: "Rain",
        icon: "10d",
        temp_min: 24,
        temp_max: 31,
        pop: 60,
      },
    ],
    events: [
      {
        event_id: "1",
        title: "テストイベント",
        started_at: "2026-07-08T19:00:00+09:00",
        place: "東京ドーム",
        address: "東京都文京区",
        area: "東京",
        accepted: 30,
        limit: 50,
        lat: 35.7,
        lon: 139.75,
        url: "https://connpass.com/event/1/",
      },
    ],
    event_count: 1,
    weather_count: 1,
    geocoded_count: 1,
    note: "材料を並べただけです。",
  };

  const dsl = await resolveOpenUiResponse({
    lastUser: "来週の東京のイベントを天気と地図で",
    text: JSON.stringify(payload),
    generateOpenUiWithPlanner: noopGenerate,
  });

  assert.ok(dsl.includes("root = Stack("), "root = Stack で始まること");
  assert.ok(dsl.includes("WeatherCard("), "WeatherCard を含むこと");
  assert.ok(dsl.includes("EventMap("), "EventMap を含むこと");
  assert.ok(dsl.includes('"東京"'), "エリア名 東京 を含むこと");
  assert.ok(dsl.includes('"Rain"'), "天気説明 Rain を含むこと");
  // 文字列リテラルが二重引用符であること（triple-quote でない）
  assert.ok(!dsl.includes('"""'), "triple-quote を使わないこと");
  console.log("生成された DSL（先頭600字）:\n", dsl.slice(0, 600));
});

test("天気なし・イベント座標なしでもエラーにならずフォールバック表示される", async () => {
  const payload = {
    area: "東京",
    period: "202607",
    weather: [],
    events: [
      {
        title: "座標なしイベント",
        started_at: "2026-07-08T19:00:00+09:00",
        place: null,
        lat: null,
        lon: null,
        accepted: 5,
        limit: null,
      },
    ],
    event_count: 1,
    weather_count: 0,
    geocoded_count: 0,
    note: "天気データを取得できませんでした。",
  };

  const dsl = await resolveOpenUiResponse({
    lastUser: "東京のイベント",
    text: JSON.stringify(payload),
    generateOpenUiWithPlanner: noopGenerate,
  });

  assert.ok(dsl.includes("root = Stack("), "root = Stack で始まること");
  assert.ok(dsl.includes("天気データを取得できませんでした"), "天気なし注記を含むこと");
  assert.ok(
    dsl.includes("座標が取得できたイベントがありません"),
    "地図なし注記を含むこと",
  );
});

test("error JSON は event-day-plan payload として扱われない（フォールバックへ）", async () => {
  const errorJson = '{"error": "OPENWEATHER_API_KEY is not set."}';
  // isEventDayPlanPayload は events/weather 配列を要求するため、
  // error JSON は弾かれて Planner 再生経路に進む（noopGenerate → null → normalize）
  const dsl = await resolveOpenUiResponse({
    lastUser: "東京",
    text: errorJson,
    generateOpenUiWithPlanner: async () => null,
  });
  // WeatherCard/EventMap は含まれないはず
  assert.ok(!dsl.includes("WeatherCard("), "error JSON から WeatherCard は生成されないこと");
});
