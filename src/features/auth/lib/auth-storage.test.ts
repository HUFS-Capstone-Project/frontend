import { Preferences } from "@capacitor/preferences";
import { afterEach, expect, it, vi } from "vitest";

import { authStorage } from "./auth-storage";
import { mobileOAuthCodeVerifierStorage as pkce } from "./mobile-oauth-code-verifier-storage";
import { mobileRefreshTokenStorage as storage } from "./mobile-refresh-token-storage";

vi.mock("./capacitor-platform", () => ({ isAndroidCapacitorApp: () => true }));
vi.mock("./auth-storage", () => ({ authStorage: { get: vi.fn(), set: vi.fn() } }));
vi.mock("@capacitor/preferences", () => ({
  Preferences: { get: vi.fn(), remove: vi.fn(), set: vi.fn() },
}));

afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

it("이전 저장소에서 가져온 토큰을 검증한 후에만 원본을 제거한다", async () => {
  vi.mocked(authStorage.get).mockResolvedValueOnce({}).mockResolvedValueOnce({ value: "mock" });
  vi.mocked(Preferences.get).mockResolvedValue({ value: "mock" });
  expect(await storage.getRefreshToken()).toBe("mock");
  expect(authStorage.set).toHaveBeenCalledWith({ key: "refresh", value: "mock" });
  expect(Preferences.remove).toHaveBeenCalledOnce();
  expect(Preferences.set).not.toHaveBeenCalled();
});

it("암호화 저장 확인에 실패하면 이전 값을 반환하거나 지우지 않는다", async () => {
  vi.mocked(authStorage.get).mockResolvedValue({});
  vi.mocked(Preferences.get).mockResolvedValue({ value: "mock" });
  await expect(storage.getRefreshToken()).rejects.toThrow();
  expect(Preferences.remove).not.toHaveBeenCalled();
});

it("로그아웃은 일부 삭제가 실패해도 다른 항목을 정리한다", async () => {
  vi.mocked(authStorage.set).mockRejectedValue(new Error("storage"));
  await expect(storage.setRefreshToken(null)).rejects.toThrow();
  expect(Preferences.remove).toHaveBeenCalledTimes(2);
});

it.each([0, 600000])("PKCE의 유효 기간과 일회성 확인 (%i ms)", async (age) => {
  vi.useFakeTimers();
  await pkce.setCodeVerifier("mock");
  const record = vi.mocked(authStorage.set).mock.calls[0][0].value;
  vi.mocked(authStorage.get)
    .mockResolvedValueOnce({ value: record ?? undefined })
    .mockResolvedValueOnce({});
  vi.advanceTimersByTime(age);
  expect(await pkce.takeCodeVerifier()).toBe(age ? null : "mock");
  expect(authStorage.set).toHaveBeenLastCalledWith({ key: "verifier", value: null });
  expect(await pkce.takeCodeVerifier()).toBeNull();
});
