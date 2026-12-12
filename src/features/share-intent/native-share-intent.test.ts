// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

import { registerShareIntentHandler } from "./native-share-intent";
import { takePendingSharedLinkUrl } from "./shared-link-storage";

const receive = vi.hoisted(() => vi.fn<(event: { text: string }) => void>());

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true },
  registerPlugin: () => ({
    addListener: (_event: string, listener: typeof receive) => receive.mockImplementation(listener),
    getPendingShare: async () => ({ text: "https://example.org/first" }),
  }),
}));

it("Android 시작 시 받은 공유와 실행 중 공유가 각각 한 번만 전달된다", async () => {
  const navigate = vi.fn();
  registerShareIntentHandler({ navigate });
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/share"));
  expect(takePendingSharedLinkUrl()).toBe("https://example.org/first");
  expect(takePendingSharedLinkUrl()).toBeNull();
  receive({ text: "invalid" });
  expect(navigate).toHaveBeenCalledOnce();
  receive({ text: "공유 (https://example.org/second)" });
  expect(takePendingSharedLinkUrl()).toBe("https://example.org/second");
  expect(navigate).toHaveBeenCalledTimes(2);
});
