const TOKYO_TIME_ZONE = "Asia/Tokyo";

type ZonedDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function formatParts(date: Date): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TOKYO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const values = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  ) as Record<string, string>;

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function formatYearMonth(yyyymm: string) {
  return `${yyyymm.slice(0, 4)}-${yyyymm.slice(4, 6)}`;
}

export function formatCurrentDateTimeLabel(now: Date = new Date()): string {
  const parts = formatParts(now);
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)} JST`;
}

export function getRelativeYearMonth(
  offset: number,
  now: Date = new Date(),
): string {
  const parts = formatParts(now);
  const totalMonths = parts.year * 12 + (parts.month - 1) + offset;
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  return `${year}${pad2(month)}`;
}

export function buildCurrentDatePromptContext(now: Date = new Date()): string {
  const parts = formatParts(now);
  const thisMonth = getRelativeYearMonth(0, now);
  const nextMonth = getRelativeYearMonth(1, now);
  const previousMonth = getRelativeYearMonth(-1, now);

  return [
    `現在日時: ${formatCurrentDateTimeLabel(now)}`,
    `今日: ${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`,
    `今月: ${formatYearMonth(thisMonth)}`,
    `来月: ${formatYearMonth(nextMonth)}`,
    `先月: ${formatYearMonth(previousMonth)}`,
    "相対日付表現（今日、今月、来月、先月、今週など）は必ずこの現在日時基準で解釈すること。",
  ].join("\n");
}
