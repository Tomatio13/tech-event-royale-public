import type { DiscoveryCardData } from "@/lib/discovery/viewModel";

type DiscoveryCardProps = {
  card: DiscoveryCardData;
};

const accentClasses: Record<DiscoveryCardData["accent"], string> = {
  red: "from-rose-500 to-orange-400",
  blue: "from-sky-500 to-cyan-400",
  green: "from-emerald-500 to-lime-400",
  amber: "from-amber-500 to-yellow-400",
};

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const points = values
    .map((value, index) => {
      const x = (index / Math.max(values.length - 1, 1)) * 100;
      const y = 36 - (value / max) * 28;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 100 40" className="h-10 w-28 overflow-visible">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function DiscoveryCard({ card }: DiscoveryCardProps) {
  return (
    <article className="rounded-[28px] border border-white/70 bg-white/82 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            {card.title}
          </p>
          <p className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-slate-950">
            {card.value}
          </p>
        </div>
        <div
          className={`rounded-full bg-gradient-to-br ${accentClasses[card.accent]} px-3 py-1 text-xs font-bold text-white`}
        >
          Live
        </div>
      </div>

      <div className="flex items-end justify-between gap-4">
        <p className="max-w-[18rem] text-sm leading-6 text-slate-600">
          {card.note}
        </p>
        <div className="text-slate-400">
          <Sparkline values={card.trend} />
        </div>
      </div>
    </article>
  );
}
