import type { ReactNode } from "react";
import { Wind } from "lucide-react";

export function EmptyState({
  title,
  description,
  action,
  compact = false,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={"empty-state" + (compact ? " empty-state--compact" : "")}>
      <div className="empty-state__icon">
        <Wind size={24} strokeWidth={1.6} />
      </div>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}
