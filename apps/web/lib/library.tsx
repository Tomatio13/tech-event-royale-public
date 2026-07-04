import { defineComponent, createLibrary } from "@openuidev/react-lang";
import { openuiLibrary, openuiPromptOptions } from "@openuidev/react-ui";
import { z } from "zod";
import { StoreLocator } from "@/components/StoreLocator";
import { WeatherCard } from "@/components/WeatherCard";
import { EventMap } from "@/components/EventMap";

/**
 * Tech Event Royale 専用 GenUI ライブラリ。
 *
 * 構成方針（@openuidev/react-lang README + react-ui README 準拠）:
 *  - ビルトイン `openuiLibrary`（Card/Table/Charts 等）をベースに
 *  - 独自コンポーネント（StoreLocator）を `defineComponent` で追加
 *  - `mergeLibraries` で統合 → FullScreen の componentLibrary に渡す
 *
 * これにより AI はビルトインの Table/Charts と
 * 独自の StoreLocator を同じ chat 内で使える。
 */

/**
 * 独自コンポーネント: 店舗検索（Leaflet + Tailwind）。
 *
 * Tailwind CSS でカード型リストを、Leaflet.js（CDN）で OpenStreetMap を描画。
 * AI は <StoreLocator title="..." stores={[...]} /> のように呼び出し、
 * 店舗名・住所・電話・営業時間・緯度経度を与えるとチャット内に
 * 店舗検索 UI がレンダリングされる。
 */
const StoreLocatorComponent = defineComponent({
  name: "StoreLocator",
  description:
    "店舗検索 UI。左に店舗カード（住所・電話・営業時間）、右に Leaflet の "
    + "OpenStreetMap を表示。カードをクリックすると地図がその店舗へ移動する。",
  props: z.object({
    title: z.string().optional().describe("見出し（省略時: 店舗検索）"),
    description: z
      .string()
      .optional()
      .describe("見出し下の補足説明文（省略可）"),
    stores: z
      .array(
        z.object({
          name: z.string().describe("店舗名"),
          address: z.string().describe("住所（郵便番号含む）"),
          phone: z.string().describe("電話番号。例: 03-1234-5678"),
          hours: z.string().describe("営業時間のテキスト"),
          lat: z.number().describe("緯度"),
          lng: z.number().describe("経度"),
          status: z.string().optional().describe("営業状況の短いテキスト"),
          badge: z.string().optional().describe("右上のバッジ（本店 など）"),
        })
      )
      .optional()
      .describe("店舗の配列。省略時は東京駅/銀座のサンプルが表示される。"),
  }),
  component: ({ props }) => {
    const stores = (props.stores ?? []).map((s) => ({
      name: s.name,
      address: s.address,
      phone: s.phone,
      hours: s.hours,
      latlng: [s.lat, s.lng] as [number, number],
      status: s.status,
      badge: s.badge,
    }));
    return (
      <StoreLocator
        title={props.title}
        description={props.description}
        stores={stores}
      />
    );
  },
});

/**
 * 独自コンポーネント: 天気カード（event-day-plan Skill の結果表示用）。
 *
 * 天気はエリア単位で1回だけ取得したもの（イベントごとに天気は変わらないため）。
 * 日付・天気・気温（min/max）・降水確率を1枚のカードで表示。
 */
const WeatherCardComponent = defineComponent({
  name: "WeatherCard",
  description:
    "天気カード。日付・天気説明・気温（最高/最低）・降水確率を1枚のカードで表示。"
    + "event-day-plan スキルの結果（エリア×日の天気サマリ）を表示するために使う。",
  props: z.object({
    area: z.string().optional().describe("エリア名（東京/大阪 等）。省略可。"),
    date: z.string().optional().describe("日付（YYYY-MM-DD）。省略可。"),
    description: z
      .string()
      .optional()
      .describe("天気の説明テキスト（例: Clear, Rain）。省略可。"),
    icon: z
      .string()
      .optional()
      .describe("OpenWeather の icon コード（例: 01d, 10d）。絵文字選択に使う。"),
    tempMin: z
      .number()
      .optional()
      .describe("最低気温（摂氏）。数値のみ。"),
    tempMax: z
      .number()
      .optional()
      .describe("最高気温（摂氏）。数値のみ。"),
    pop: z
      .number()
      .optional()
      .describe("降水確率（0-100）。数値のみ。"),
  }),
  component: ({ props }) => {
    return (
      <WeatherCard
        area={props.area}
        date={props.date}
        description={props.description}
        icon={props.icon}
        tempMin={props.tempMin}
        tempMax={props.tempMax}
        pop={props.pop}
      />
    );
  },
});

/**
 * 独自コンポーネント: イベント地図（event-day-plan Skill の結果表示用）。
 *
 * Leaflet + OpenStreetMap でイベントマーカーを描画。
 * DiscoveryEventMap.tsx と同じ機構だが、チャット GenUI 向けの軽量版。
 */
const EventMapComponent = defineComponent({
  name: "EventMap",
  description:
    "イベント地図。Leaflet の OpenStreetMap でイベントマーカー（タイトル・時間・申込）を表示。"
    + "event-day-plan スキルの結果（イベント一覧）を地図で可視化するために使う。",
  props: z.object({
    title: z.string().optional().describe("地図の見出し。省略可。"),
    events: z
      .array(
        z.object({
          title: z.string().describe("イベント名"),
          place: z.string().describe("会場名"),
          lat: z.number().describe("緯度"),
          lng: z.number().describe("経度"),
          startedAt: z.string().describe("開始日時の表示テキスト"),
          url: z.string().optional().describe("connpass のイベント URL。省略可。"),
          fill: z.string().describe("申込状況のテキスト（例: 30/50）"),
        }),
      )
      .optional()
      .describe("イベントの配列。lat/lng が必要。省略時は空の地図になる。"),
  }),
  component: ({ props }) => {
    return <EventMap title={props.title} events={props.events} />;
  },
});

const customLibrary = createLibrary({
  components: [StoreLocatorComponent, WeatherCardComponent, EventMapComponent],
});

/**
 * 統合ライブラリ: ビルトイン + 独自。
 * FullScreen の componentLibrary に渡すと、アシスタントメッセージが
 * GenUI Renderer で描画される（react-ui types.d.ts SharedChatUIProps 準拠）。
 *
 * ※ `mergeLibraries` API は存在しないため、ビルトイン openuiLibrary.components
 *    （readonly Record<string, DefinedComponent>）と独自コンポーネントを
 *    1つの LibraryDefinition に集めて createLibrary で再構築する
 *    （lang-core Library/LibraryDefinition インターフェース準拠）。
 */
export const techEventLibrary = createLibrary({
  components: [
    ...Object.values(openuiLibrary.components),
    ...Object.values(customLibrary.components),
  ],
  root: openuiLibrary.root,
  componentGroups: [
    ...(openuiLibrary.componentGroups ?? []),
    ...(customLibrary.componentGroups ?? []),
  ],
});

/**
 * Planner/Insight Agent の system に注入する OpenUI Lang プロンプト。
 * library.prompt() がコンポーネント一覧 + 構文規則を自動生成する。
 */
export const techEventSystemPrompt = techEventLibrary.prompt({
  ...openuiPromptOptions,
  preamble: `${openuiPromptOptions.preamble ?? ""}

あなたは connpass の IT イベント参加者数を分析する「Tech Event Royale」アシスタントです。
回答は OpenUI Lang（関数呼び出し形式）で出力し、必要に応じて Table/Charts/StoreLocator/WeatherCard/EventMap 等で可視化してください。
ユーザーが店舗検索・地図表示・所在地一覧を求めた場合は StoreLocator(title, description, stores) を使って可視化してください。
ユーザーが「イベント×天気」「その日のイベントと天気」「イベントを地図で」を求めた場合は WeatherCard(area, date, description, icon, tempMin, tempMax, pop) と EventMap(title, events) を組み合わせて可視化してください。
Google Maps の画像 URL（maps.googleapis.com 等）は出力しないこと。地図は StoreLocator または EventMap の OpenStreetMap のみを使うこと。
JSON や json-render の Spec 形式は使わず、OpenUI Lang のみを出力してください。

## 文字列リテラル（厳守）
- OpenUI Lang の文字列は二重引用符 "..." のみ。triple-quote（"""..."""）は絶対に使わないこと。
  改行は \\n、二重引用符は \\" とエスケープすること。
  triple-quote を使うと MarkDownRenderer 等の引数が壊れ、画面が描画されなくなる（実証済み）。`,
});
