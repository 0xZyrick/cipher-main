// Home-screen notices: the battle's XP and unlock news slide down from under the profile head; the x
// sends each one back up. Nothing here lingers — a dismissed toast is gone for good.
import { useState } from "react";
import type { SaveToast } from "../campaign/save.ts";

export function ToastStack({ toasts, onDismiss }: { toasts: SaveToast[]; onDismiss: (id: string) => void }) {
  const [leaving, setLeaving] = useState<string | null>(null);
  const close = (id: string) => {
    if (leaving) return;
    setLeaving(id);
    window.setTimeout(() => { setLeaving(null); onDismiss(id); }, 280);
  };
  return (
    <div className="toast-stack" role="status" aria-live="polite" aria-label="Battle news">
      {toasts.map((t) => (
        <div key={t.id} className={`toast${leaving === t.id ? " out" : ""}`}>
          <span className="toast-copy"><b>{t.title}</b><span>{t.text}</span></span>
          <button className="toast-x" aria-label="Close" onClick={() => close(t.id)}>&times;</button>
        </div>
      ))}
    </div>
  );
}
