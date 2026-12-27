import { CheckCircle2, Info } from "lucide-react";

export interface ToastState {
  id: number;
  message: string;
  tone?: "success" | "info";
}

export function Toast({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  return (
    <div className={"toast" + (toast.tone === "info" ? " toast--info" : "")} role="status" aria-live="polite">
      {toast.tone === "info" ? <Info size={16} /> : <CheckCircle2 size={16} />}
      <span>{toast.message}</span>
    </div>
  );
}
