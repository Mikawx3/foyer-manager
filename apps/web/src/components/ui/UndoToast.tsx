import { toast } from "sonner";

export const UNDO_TOAST_MS = 8000;

/**
 * Message with an Undo button. The shrinking bar is the timer itself: the message closes when
 * the bar is empty, and pausing the bar (hover, keyboard focus) keeps the message open.
 */
export function showUndoToast({
  message,
  detail,
  undoLabel,
  onUndo,
}: {
  message: string;
  detail: string;
  undoLabel: string;
  onUndo: () => void;
}): void {
  let undone = false;
  const id = toast.success(message, {
    duration: Infinity,
    description: (
      <>
        <span className="line-clamp-1">{detail}</span>
        <span
          className="undo-toast-bar"
          style={{ animationDuration: `${UNDO_TOAST_MS}ms` }}
          onAnimationEnd={() => toast.dismiss(id)}
          aria-hidden
        />
      </>
    ),
    action: {
      label: undoLabel,
      onClick: () => {
        if (!undone) {
          undone = true;
          onUndo();
        }
      },
    },
  });
}
