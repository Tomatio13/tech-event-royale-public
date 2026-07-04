import type { DiscoveryEvent } from "@/lib/discovery/types";

type EventResultCardProps = {
  event: DiscoveryEvent;
};

function EventMetric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl bg-slate-100/80 px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}

export function EventResultCard({ event }: EventResultCardProps) {
  const capacityRate = Math.round((event.accepted / event.capacity) * 100);
  const acceptedDisplay = `${event.accepted}人/${event.capacity}人`;

  return (
    <article className="rounded-[28px] border border-white/70 bg-white/84 p-5 shadow-[0_22px_60px_rgba(15,23,42,0.07)] backdrop-blur transition hover:-translate-y-0.5 hover:shadow-[0_28px_80px_rgba(15,23,42,0.12)]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="mb-2 flex flex-wrap gap-2">
              {event.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-slate-950 px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] text-white"
                >
                  {tag}
                </span>
              ))}
            </div>
            <h3 className="text-xl font-semibold tracking-[-0.03em] text-slate-950">
              <a
                href={event.url}
                target="_blank"
                rel="noreferrer"
                className="transition hover:text-sky-700 hover:underline"
              >
                {event.title}
              </a>
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              {event.organizer} ・ {event.area} ・ {event.startDate}
            </p>
          </div>

          <div className="rounded-[22px] bg-emerald-50 px-4 py-3 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
              Momentum
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-[-0.04em] text-emerald-900">
              +{event.delta30m}
            </p>
          </div>
        </div>

        <p className="text-sm leading-6 text-slate-600">{event.summary}</p>

        <div className="grid gap-3 sm:grid-cols-4">
          <EventMetric label="参加者数/定員" value={acceptedDisplay} />
          <EventMetric label="満員率" value={`${capacityRate}%`} />
          <EventMetric label="開催地" value={event.area} />
          <EventMetric label="更新" value={event.updatedAt} />
        </div>
      </div>
    </article>
  );
}
