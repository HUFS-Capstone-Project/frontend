// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { useAuthStore } from "@/store/auth-store";

import { completeMobileLoginAfterExchange } from "./mobile-login";
import { registerMobileOAuthCallbackHandler } from "./mobile-oauth";
import { mobileOAuthCodeVerifierStorage as pkce } from "./mobile-oauth-code-verifier-storage";

const events = vi.hoisted(() => ({
  callback: vi.fn<(event: { url: string }) => Promise<void>>(),
  finished: vi.fn<() => void>(),
  close: vi.fn(),
}));
vi.mock("@capacitor/app", () => ({
  App: {
    getLaunchUrl: async () => undefined,
    addListener: (_name: string, fn: typeof events.callback) => {
      events.callback.mockImplementation(fn);
    },
  },
}));
vi.mock("@capacitor/browser", () => ({
  Browser: {
    addListener: (_name: string, fn: typeof events.finished) => {
      events.finished.mockImplementation(fn);
    },
    close: events.close,
  },
}));
vi.mock("./capacitor-platform", () => ({ isAndroidCapacitorApp: () => true }));
vi.mock("./mobile-login", () => ({ completeMobileLoginAfterExchange: vi.fn() }));
vi.mock("./mobile-oauth-code-verifier-storage", () => ({
  mobileOAuthCodeVerifierStorage: {
    removeLegacyVerifier: vi.fn(async () => {}),
    takeCodeVerifier: vi.fn(),
    removeCodeVerifier: vi.fn(async () => {}),
  },
}));
const navigate = vi.fn();
registerMobileOAuthCallbackHandler({ navigate });
const callback = { url: "udidura://auth/callback?code=mock" };

afterEach(() => {
  useAuthStore.getState().logout();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it("진행 중인 로그인 없이 받은 콜백은 기존 세션을 유지한다", async () => {
  useAuthStore.getState().signIn("mock", { nickname: null, hasCompletedOnboarding: true });
  await events.callback(callback);
  expect(pkce.takeCodeVerifier).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
  expect(useAuthStore.getState().isLoggedIn).toBe(true);
});

it("다른 경로와 verifier 없는 콜백을 무시한다", async () => {
  await events.callback({ url: "udidura://auth/other" });
  vi.mocked(pkce.takeCodeVerifier).mockResolvedValueOnce(null);
  await events.callback(callback);
  expect(pkce.takeCodeVerifier).toHaveBeenCalledOnce();
  expect(events.close).not.toHaveBeenCalled();
  expect(completeMobileLoginAfterExchange).not.toHaveBeenCalled();
});

it("탭 닫기와 콜백이 연달아 발생해도 교환은 한 번만 수행한다", async () => {
  vi.useFakeTimers();
  vi.mocked(pkce.takeCodeVerifier).mockResolvedValueOnce("mock");
  events.finished();
  await Promise.all([events.callback(callback), events.callback(callback)]);
  await vi.advanceTimersByTimeAsync(2000);
  expect(completeMobileLoginAfterExchange).toHaveBeenCalledOnce();
  expect(pkce.removeCodeVerifier).not.toHaveBeenCalled();
});

it("탭만 닫으면 대기 중인 verifier를 폐기한다", async () => {
  vi.useFakeTimers();
  events.finished();
  await vi.advanceTimersByTimeAsync(2000);
  expect(pkce.removeCodeVerifier).toHaveBeenCalledOnce();
});
