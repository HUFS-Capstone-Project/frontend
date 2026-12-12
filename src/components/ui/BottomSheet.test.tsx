// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { BottomSheet } from "./BottomSheet";

it("시트를 다시 렌더링해도 기록이 중복되지 않고 Escape 후 포커스가 돌아간다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const trigger = document.createElement("button");
  const host = document.createElement("div");
  document.body.append(trigger, host);
  trigger.focus();
  const root = createRoot(host);
  const push = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const close = vi.fn();
  try {
    for (let i = 0; i < 2; i++) {
      await act(async () =>
        root.render(
          <BottomSheet label="지역 선택" open onClose={() => close()}>
            <button>선택</button>
          </BottomSheet>,
        ),
      );
    }
    expect(document.activeElement?.getAttribute("aria-label")).toBe("지역 선택");
    expect(push).toHaveBeenCalledOnce();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(close).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledOnce();
    await act(async () => root.render(null));
    expect(document.activeElement).toBe(trigger);
  } finally {
    await act(async () => root.unmount());
    trigger.remove();
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
