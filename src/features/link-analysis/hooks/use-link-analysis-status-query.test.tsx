// @vitest-environment jsdom
import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { createQueryClient } from "@/shared/lib/query-client";

import { linkAnalysisService } from "../api/link-analysis-service";
import { useLinkAnalysisStatusQuery } from "./use-link-analysis-status-query";

vi.mock("../api/link-analysis-service", () => ({
  linkAnalysisService: { getLinkAnalysis: vi.fn() },
}));

function Status({ room }: { room: string }) {
  useLinkAnalysisStatusQuery({ roomId: room, analysisRequestId: 1 });
  return null;
}

it("진행 중 2초 폴링, 숨김 중 중단, 복귀 시 즉시 조회, 완료 및 방 전환 처리", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const client = createQueryClient();
  const root = createRoot(document.createElement("div"));
  const get = vi.mocked(linkAnalysisService.getLinkAnalysis);
  const data = {
    linkId: 1,
    analysisRequestId: 1,
    originalUrl: null,
    candidatePlaces: [],
    linkStats: null,
  };
  get.mockResolvedValue({ ...data, status: "PROCESSING" });
  const render = (room: string) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Status room={room} />
        </QueryClientProvider>,
      );
    });
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  try {
    await render("a");
    await advance(2000);
    expect(get).toHaveBeenCalledTimes(2);
    focusManager.setFocused(false);
    await advance(60000);
    expect(get).toHaveBeenCalledTimes(2);
    get.mockResolvedValue({ ...data, status: "SUCCEEDED" });
    await act(async () => {
      focusManager.setFocused(true);
    });
    await advance(6000);
    expect(get).toHaveBeenCalledTimes(3);
    get.mockImplementation(() => new Promise(() => {}));
    await render("b");
    const signal = get.mock.calls[3][2];
    expect(signal?.aborted).toBe(false);
    await render("c");
    expect(signal?.aborted).toBe(true);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    focusManager.setFocused(undefined);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
