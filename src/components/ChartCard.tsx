import type { ReactNode } from "react";

export function ChartCard({
  index,
  tag,
  title,
  subtitle,
  action,
  footer,
  children,
  className = "",
}: {
  index: string;
  tag: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <article className={"chart-card " + className}>
      <header className="chart-card__head">
        <div className="chart-card__heading">
          <div className="figure-kicker">
            <span>{index}</span>
            <span className="figure-kicker__line" />
            <span>{tag}</span>
          </div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {action ? <div className="chart-card__action">{action}</div> : null}
      </header>
      <div className="chart-card__body">{children}</div>
      {footer ? <div className="chart-card__foot">{footer}</div> : null}
    </article>
  );
}
