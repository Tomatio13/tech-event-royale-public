#!/usr/bin/env python3
"""connpass v2 API からイベントを取得し、Elasticsearch bulk 用 NDJSON を stdout に出力する。

architecture.md §3.2.2 / poc/scripts/seed-es.sh のインデックス設計に準拠:
  - events             : イベントマスタ（_id = event_id で upsert）
  - participant_history: 日次スナップショット（_id = "<event_id>#<YYYY-MM-DD>"）

ES へは直接触らず、NDJSON のみを stdout に出力する。投入は curl の _bulk API に任せる
（poc/scripts/nightly_connpass_ingest.sh を参照）。

外部依存なし。Python 標準ライブラリのみで完結する（connpass-skill 不要）。

前提環境変数:
  CONNPASS_API_KEY  : connpass API v2 の API キー（必須）

使い方:
  python3 fetch_connpass.py                          # 当月〜翌々月を取得
  python3 fetch_connpass.py --ym 202607 --ym 202608  # 取得月を明示指定
  python3 fetch_connpass.py --summary | head -8      # 取得のみ確認
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

# ============================================================
# connpass v2 API クライアント（標準ライブラリのみ）
# ============================================================
API_BASE_URL = "https://connpass.com/api/v2/events/"
DEFAULT_TIMEOUT_SECONDS = 20
USER_AGENT = "connpass-ingest/0.1 (+https://connpass.com/about/api/v2/)"
PAGE_SIZE = 100                 # connpass v2 の count 上限
SLEEP_BETWEEN_PAGES = 1.0       # レート制限(429)回避用のページ間 sleep（秒）

PREFECTURE_NAME_TO_CODE = {
    "北海道": "hokkaido",
    "青森県": "aomori",
    "岩手県": "iwate",
    "宮城県": "miyagi",
    "秋田県": "akita",
    "山形県": "yamagata",
    "福島県": "fukushima",
    "茨城県": "ibaraki",
    "栃木県": "tochigi",
    "群馬県": "gunma",
    "埼玉県": "saitama",
    "千葉県": "chiba",
    "東京都": "tokyo",
    "神奈川県": "kanagawa",
    "山梨県": "yamanashi",
    "長野県": "nagano",
    "新潟県": "niigata",
    "富山県": "toyama",
    "石川県": "ishikawa",
    "福井県": "fukui",
    "岐阜県": "gifu",
    "静岡県": "shizuoka",
    "愛知県": "aichi",
    "三重県": "mie",
    "滋賀県": "shiga",
    "京都府": "kyoto",
    "大阪府": "osaka",
    "兵庫県": "hyogo",
    "奈良県": "nara",
    "和歌山県": "wakayama",
    "鳥取県": "tottori",
    "島根県": "shimane",
    "岡山県": "okayama",
    "広島県": "hiroshima",
    "山口県": "yamaguchi",
    "徳島県": "tokushima",
    "香川県": "kagawa",
    "愛媛県": "ehime",
    "高知県": "kochi",
    "福岡県": "fukuoka",
    "佐賀県": "saga",
    "長崎県": "nagasaki",
    "熊本県": "kumamoto",
    "大分県": "oita",
    "宮崎県": "miyazaki",
    "鹿児島県": "kagoshima",
    "沖縄県": "okinawa",
}
ONLINE_KEYWORDS = ("オンライン", "online", "zoom", "discord", "youtube", "meet", "teams")


class ConnpassError(RuntimeError):
    """connpass リクエストまたは正規化の失敗。"""


def _api_key() -> str:
    key = os.getenv("CONNPASS_API_KEY")
    if not key:
        raise ConnpassError(
            "CONNPASS_API_KEY が未設定です。connpass API v2 は API キーが必須です。"
        )
    return key


def _build_request(params: dict[str, Any]) -> urllib.request.Request:
    clean = {k: v for k, v in params.items() if v is not None and v != ""}
    query = urllib.parse.urlencode(clean, doseq=True)
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
        "X-API-Key": _api_key(),
    }
    return urllib.request.Request(f"{API_BASE_URL}?{query}", headers=headers)


def fetch_events(params: dict[str, Any]) -> dict[str, Any]:
    """connpass v2 events API を1リクエスト分呼ぶ。payload(dict)を返す。"""
    request = _build_request(params)
    try:
        with urllib.request.urlopen(request, timeout=DEFAULT_TIMEOUT_SECONDS) as resp:
            payload = resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace").strip()
        if exc.code == 401:
            raise ConnpassError("HTTP 401。CONNPASS_API_KEY を確認してください。") from exc
        if exc.code == 403:
            raise ConnpassError("HTTP 403。API キーのスコープ・リクエスト頻度を確認してください。") from exc
        if exc.code == 429:
            raise ConnpassError("HTTP 429。レート制限。しばらく待って再試行してください。") from exc
        raise ConnpassError(f"connpass API が HTTP {exc.code} を返しました: {detail[:160]}") from exc
    except urllib.error.URLError as exc:
        raise ConnpassError(f"connpass API リクエスト失敗: {exc.reason}") from exc

    try:
        parsed = json.loads(payload)
    except json.JSONDecodeError as exc:
        raise ConnpassError("connpass API が JSON 以外を返しました。") from exc
    if not isinstance(parsed, dict):
        raise ConnpassError("connpass API の応答形状が不正です。")
    return parsed


# ============================================================
# イベント正規化（connpass API → 内部ドキュメント表現）
# ============================================================
def _parse_dt(value: str | None) -> dt.datetime | None:
    if not value:
        return None
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)


def _normalize_text(value: str | None) -> str:
    return (value or "").strip().casefold()


def derive_prefecture(raw: dict[str, Any]) -> str | None:
    """address/place から connpass API v2 互換の prefecture code を導出する。"""
    address = raw.get("address")
    place = raw.get("place")
    haystacks = [address, place]

    normalized = " ".join(_normalize_text(v) for v in haystacks if v)
    if any(keyword in normalized for keyword in ONLINE_KEYWORDS):
        return "online"

    for prefecture_name, code in PREFECTURE_NAME_TO_CODE.items():
        if any(prefecture_name in (value or "") for value in haystacks):
            return code
    return None


def normalize_event(raw: dict[str, Any]) -> dict[str, Any]:
    """connpass API の1イベントを内部表現に正規化する。

    スキーマは architecture.md の events/participant_history に必要な分を抽出する。
    """
    group = raw.get("group") if isinstance(raw.get("group"), dict) else None
    return {
        "event_id": raw.get("id"),
        "title": raw.get("title"),
        "started_at": raw.get("started_at"),
        "ended_at": raw.get("ended_at"),
        "place": raw.get("place"),
        "address": raw.get("address"),
        "prefecture": derive_prefecture(raw),
        "accepted": raw.get("accepted"),
        "waiting": raw.get("waiting"),
        "limit": raw.get("limit"),
        "owner_nickname": raw.get("owner_nickname"),
        "series": {
            "id": group.get("id"),
            "subdomain": group.get("subdomain"),
            "title": group.get("title"),
            "url": group.get("url"),
        }
        if group
        else None,
    }


def fetch_all_events(
    ym_list: list[str],
    *,
    max_records_per_month: int,
    keywords: list[str] | None = None,
) -> list[dict[str, Any]]:
    """ym ごとに分割取得しつつページングで取得し、normalize したイベントを返す。

    月ごとに分割する理由: ym を1クエリにまとめて order=2(開催日昇順) で取得すると、
    未来イベントが優先されて max_records 上限に達し、過去月が1件も取れない。
    月分割により各月から確実に max_records_per_month 件ずつ取得できる。

    keywords を指定した場合は keyword_or（OR 検索）で絞り込む。
    """
    collected: list[dict[str, Any]] = []
    for ym in ym_list:
        month_count = 0
        start = 1
        while month_count < max_records_per_month:
            params: dict[str, Any] = {
                "ym": ym,
                "count": PAGE_SIZE,
                "start": start,
                "order": 2,  # 開催日順
            }
            if keywords:
                params["keyword_or"] = keywords
            payload = fetch_events(params)
            raw_events = payload.get("events")
            if not isinstance(raw_events, list) or not raw_events:
                break

            for raw in raw_events:
                if month_count >= max_records_per_month:
                    break
                collected.append(normalize_event(raw))
                month_count += 1

            results_available = payload.get("results_available") or 0
            start += len(raw_events)
            if start > results_available:
                break

            time.sleep(SLEEP_BETWEEN_PAGES)

        time.sleep(SLEEP_BETWEEN_PAGES)

    return collected


# ============================================================
# NDJSON 出力（ES bulk 形式）
# ============================================================
def jst_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=9)))


def _month_offset(base: dt.date, offset: int) -> str:
    """base の月から offset 月ずらした YYYYMM を返す（offset 負=過去）。"""
    return (base.replace(day=1) + dt.timedelta(days=32 * offset)).strftime("%Y%m")


def default_ym_list(past_months: int, future_months: int) -> list[str]:
    """過去 past_months 月〜未来 future_months 月の YYYYMM リストを返す。

    過去イベントも取得することで、同シリーズ(owner_group)の過去実績から
    参加者予測（predict-attendance Skill）の回帰データを蓄積する。
    """
    today = jst_now().date()
    return [_month_offset(today, m) for m in range(-past_months, future_months + 1)]


def is_findy(owner_group: str | None, title: str | None) -> bool:
    """owner_group または title に "findy" を含むかで Findy 主催を推定する。

    ダッシュボードのバトルネタ用補助フラグ。誤判定リスクは許容する。
    """
    haystack = " ".join((owner_group or "", title or "")).casefold()
    return "findy" in haystack


def emit_events_doc(event: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """events インデックス用の (action 行, source 行) を作る。_id = event_id で upsert。"""
    series = event.get("series") or {}
    owner_group = series.get("title")
    title = event.get("title")
    source = {
        "event_id": event.get("event_id"),
        "title": title,
        "owner_group": owner_group,
        "is_findy": is_findy(owner_group, title),
        "started_at": event.get("started_at"),
        "place": event.get("place"),
        "prefecture": event.get("prefecture"),
        "tags": [],  # connpass API にはタグ相当がないため空配列
        "accepted": event.get("accepted") or 0,
    }
    action = {"index": {"_index": "events", "_id": str(event.get("event_id"))}}
    return json.dumps(action, ensure_ascii=False), source


def emit_history_doc(
    event: dict[str, Any],
    captured_at: dt.datetime,
) -> tuple[str, dict[str, Any]]:
    """participant_history 用の (action 行, source 行) を作る。

    _id = "<event_id>#<YYYY-MM-DD>" で1日1スナップショット。
    delta_from_last は取得側では計算せず 0（後段クエリで accepted の時系列差分を算出する）。
    """
    event_id = event.get("event_id")
    captured_date = captured_at.date().isoformat()
    source = {
        "event_id": event_id,
        "captured_at": captured_at.isoformat(),
        "accepted": event.get("accepted") or 0,
        "waiting": event.get("waiting") or 0,
        "limit": event.get("limit") or 0,
        "delta_from_last": 0,
    }
    action = {
        "index": {
            "_index": "participant_history",
            "_id": f"{event_id}#{captured_date}",
        }
    }
    return json.dumps(action, ensure_ascii=False), source


def emit_bulk_ndjson(events: list[dict[str, Any]], captured_at: dt.datetime) -> int:
    """events/participant_history 両方の bulk 行を stdout に出力。出力レコード数を返す。

    パイプ先（head など）が早期に閉じた場合は BrokenPipeError になるが、
    それは正常系（必要な分だけ読まれた）なので静かに終了する。
    """
    out = sys.stdout
    records = 0
    try:
        for event in events:
            if event.get("event_id") is None:
                continue
            action_line, events_source = emit_events_doc(event)
            out.write(action_line + "\n")
            out.write(json.dumps(events_source, ensure_ascii=False) + "\n")
            records += 1
            hist_action, hist_source = emit_history_doc(event, captured_at)
            out.write(hist_action + "\n")
            out.write(json.dumps(hist_source, ensure_ascii=False) + "\n")
            records += 1
    except BrokenPipeError:
        try:
            out.close()
        except BrokenPipeError:
            pass
        # Python が flush で再送するのを防ぐため devnull に差し替え
        devnull = os.open(os.devnull, os.O_WRONLY)
        os.dup2(devnull, 1)
        raise SystemExit(0)
    return records


# ============================================================
# CLI
# ============================================================
DEFAULT_MAX_RECORDS_PER_MONTH = 1000  # 月あたり安全上限
DEFAULT_PAST_MONTHS = 6         # 既定で過去6ヶ月分を取得（予測の回帰データ用）
DEFAULT_FUTURE_MONTHS = 2       # 既定で未来2ヶ月分を取得（申込み中イベント）


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="connpass v2 からイベントを取得し、ES bulk 用 NDJSON を stdout 出力する。"
    )
    parser.add_argument(
        "--ym",
        action="append",
        help="取得する開催月(YYYYMM)。複数回指定可。省略時は過去6ヶ月〜翌々月を自動指定。",
    )
    parser.add_argument(
        "--past-months",
        type=int,
        default=DEFAULT_PAST_MONTHS,
        help=f"--ym 未指定時に過何ヶ月分遡るか。既定 {DEFAULT_PAST_MONTHS}。"
             "過去イベントの参加者数は predict-attendance の回帰データになる。",
    )
    parser.add_argument(
        "--future-months",
        type=int,
        default=DEFAULT_FUTURE_MONTHS,
        help=f"--ym 未指定時に未何ヶ月先まで取得するか。既定 {DEFAULT_FUTURE_MONTHS}。",
    )
    parser.add_argument(
        "--keyword",
        type=str,
        default=None,
        help="カンマ区切りのキーワード。keyword_or(OR 検索) で絞り込む。例: 'AI,LLM,機械学習'。",
    )
    parser.add_argument(
        "--max-records-per-month",
        type=int,
        default=DEFAULT_MAX_RECORDS_PER_MONTH,
        help=f"月あたりの最大取得件数。既定 {DEFAULT_MAX_RECORDS_PER_MONTH}。"
             "月ごとに分割取得するため、各月からこの件数ずつ取れる。",
    )
    parser.add_argument(
        "--summary",
        action="store_true",
        help="取得件数などのサマリを stderr に出力する（cron ログ解析用）。",
    )
    return parser


def main() -> None:
    args = build_parser().parse_args()

    if not os.getenv("CONNPASS_API_KEY"):
        print(
            "CONNPASS_API_KEY が未設定です。connpass API v2 は API キーが必須です。",
            file=sys.stderr,
        )
        raise SystemExit(2)

    ym_list = (
        args.ym
        if args.ym
        else default_ym_list(args.past_months, args.future_months)
    )
    keywords = (
        [k.strip() for k in args.keyword.split(",") if k.strip()]
        if args.keyword
        else None
    )
    captured_at = jst_now()

    if args.summary:
        print(
            f"[fetch_connpass] ym={ym_list} keyword={keywords or '(none)'} "
            f"max_per_month={args.max_records_per_month}",
            file=sys.stderr,
        )

    try:
        events = fetch_all_events(
            ym_list,
            max_records_per_month=args.max_records_per_month,
            keywords=keywords,
        )
    except ConnpassError as exc:
        print(f"connpass API エラー: {exc}", file=sys.stderr)
        raise SystemExit(1)

    records = emit_bulk_ndjson(events, captured_at)

    if args.summary:
        print(
            f"[fetch_connpass] events={len(events)} bulk_records={records}",
            file=sys.stderr,
        )


if __name__ == "__main__":
    main()
