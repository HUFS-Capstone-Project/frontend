import { useLayoutEffect, useRef } from "react";

/** 지도와 함께 조작하는 비모달 시트는 포커스를 가두지 않는다. */
export function useDialogFocus(active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !active) return;
    const previous = document.activeElement;
    if (!dialog.contains(previous)) dialog.focus({ preventScroll: true });

    function cycle(event: KeyboardEvent) {
      if (event.key !== "Tab" || event.defaultPrevented || !dialog) return;
      const controls = Array.from(
        dialog.querySelectorAll<HTMLElement>("a[href],button,input,select,textarea,[tabindex]"),
      ).filter(
        (el) =>
          el.tabIndex >= 0 &&
          !el.matches(":disabled") &&
          el.getClientRects().length &&
          getComputedStyle(el).visibility !== "hidden",
      );
      const first = controls[0];
      const last = controls.at(-1);
      const current = document.activeElement;
      if (!first || current === dialog || current === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    dialog.addEventListener("keydown", cycle);
    return () => {
      dialog.removeEventListener("keydown", cycle);
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        dialog.contains(document.activeElement)
      ) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [active]);
  return ref;
}
