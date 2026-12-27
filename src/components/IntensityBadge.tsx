import { intensityOf } from "../lib/theme";

export function IntensityBadge({ wind, compact = false }: { wind: number; compact?: boolean }) {
  const level = intensityOf(wind);
  return (
    <span
      className={"intensity-badge" + (compact ? " intensity-badge--compact" : "")}
      style={{ background: level.soft }}
      title={level.en + " · " + level.label}
    >
      <span className="intensity-badge__dot" style={{ background: level.color }} />
      {level.label}
    </span>
  );
}
