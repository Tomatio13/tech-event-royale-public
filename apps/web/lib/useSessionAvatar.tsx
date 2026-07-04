"use client";

import { useMemo } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useThreadList } from "@openuidev/react-headless";
import { Avatar } from "@humation/react";
import { humation1 } from "@humation/assets-humation-1";

/**
 * セッション（スレッド）別アバターを humation で生成する（POC10 Phase 1）。
 *
 * 仕様:
 *  - seed は現在選択中の `threadId` から派生（ソルト + FNV-1a 風ハッシュ）
 *  - 同一スレッド → 同一 seed → 同一アバター（humation は決定論的）
 *  - 新規スレッド選択 → seed 変化 → アバター切替
 *  - threadId 未選択時は固定のフォールバック seed
 *
 * humation は AI/API 不要・クライアント完結のため、アイコン生成で
 * 外部呼び出し・コスト・ハルシネーションリスクは増えない（POC8/9 思想と整合）。
 *
 * ⚠️ `renderToStaticMarkup` をモジュール評価時（SSR パス）に呼ぶとサーバー
 *    React レンダラーが壊れるため、dataURL 生成はすべてクライアント側の
 *    フック/`useMemo` 内（= SSR 後のクライアント描画時）に遅延させる。
 *    モジュールトップレベルでの生成は行わないこと。
 *
 * ⚠️ `useThreadList` は `ChatProvider`（`FullScreen` が内蔵）の内側でしか呼べない。
 *    `useSessionAvatar(Element)` は `FullScreen` 配下（`assistantMessage` 等）で使用し、
 *    `Home` 本体（Provider 外）では使わないこと。
 *    Provider 外の `logoUrl` 向けには `useHeaderAvatarUrl()` を使う。
 */

const SEED_SALT = "tech-event-royale";
/** threadId が未選択時に使うフォールバック seed（固定・リロード不変） */
const FALLBACK_SESSION_SEED = "anon-tech-event-royale";
/** ヘッダー logoUrl 用の固定 seed（スレッドに依存しないブランドアイコン） */
const HEADER_AVATAR_SEED = "tech-event-royale-brand";

/**
 * 任意の文字列から FNV-1a 風の 32bit ハッシュを生成し、16進文字列として返す。
 * humation の seed に偏りが出ないよう、`t_<timestamp>` を散らす目的。
 */
function hashToFnv(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    /*
     * FNV-1a の乗数。Math.imul で 32bit オーバーフローを安全に扱う。
     * 論理右シフトで常に正の 32bit 値にする。
     */
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** スレッド識別子から humation の seed 文字列を派生させる */
function deriveSeed(threadId: string | null): string {
  if (!threadId) return FALLBACK_SESSION_SEED;
  return `session-${hashToFnv(`${SEED_SALT}:${threadId}`)}`;
}

/** humation の <Avatar> を SVG 文字列化 → dataURL に変換（クライアント側でのみ呼ぶ） */
function buildAvatarDataUrl(seed: string, size = 128): string {
  const svg = renderToStaticMarkup(
    <Avatar assets={humation1} seed={seed} size={size} />,
  );
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * ヘッダー `logoUrl` 用の固定ブランドアバター dataURL を返すフック。
 * スレッドに依存しないため Provider 外（`Home` 本体）で安全に呼べる。
 * SSR 中は空文字を返し、クライアント描画後に dataURL を生成して渡す
 * （`renderToStaticMarkup` を SSR パスで走らせないため）。
 */
export function useHeaderAvatarUrl(): string {
  return useMemo(() => buildAvatarDataUrl(HEADER_AVATAR_SEED), []);
}

/**
 * 現在のスレッドに対応するアバター dataURL を返す（ChatProvider 内で使用）。
 * 同一 threadId なら `useMemo` で再計算をスキップ。
 *
 * ※ Provider 外で呼ぶと `useChatStore must be used within a <ChatProvider>`
 *    エラーになるため、`FullScreen` 配下のコンポーネントでのみ使用すること。
 */
export function useSessionAvatar(): string {
  const threadId = useThreadList((state) => state.selectedThreadId);
  return useMemo(() => buildAvatarDataUrl(deriveSeed(threadId)), [threadId]);
}

/** 現在のスレッドに対応するアバターの React 要素を返す（吹き出し用・Provider 内） */
export function useSessionAvatarElement(size = 36) {
  const threadId = useThreadList((state) => state.selectedThreadId);
  const seed = useMemo(() => deriveSeed(threadId), [threadId]);
  /*
   * アバターは吹き出しの左に置かれるため、キャラの顔を吹き出し側（右）へ向ける。
   * humation は反転機能を持たないため CSS の scaleX(-1) で水平反転させる。
   */
  return useMemo(
    () => (
      <div style={{ transform: "scaleX(-1)" }}>
        <Avatar assets={humation1} seed={seed} size={size} />
      </div>
    ),
    [seed, size],
  );
}
