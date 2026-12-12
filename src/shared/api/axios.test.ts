// @vitest-environment jsdom
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mobileAuthApi } from "@/features/auth/api/mobile-auth-api";
import { clearMobileAuthArtifacts } from "@/features/auth/lib/mobile-auth-cleanup";
import { dateCourseApi } from "@/features/course-planner/api/date-course-api";
import { retryQuery, retryQueryOnce } from "@/shared/lib/query-client";
import type { ApiErrorResponse } from "@/shared/types/api-types";
import { useAuthStore } from "@/store/auth-store";

import { api } from "./axios";
import { normalizeAxiosError } from "./error";
import { webAuthClient } from "./web-auth-client";

vi.mock("@/features/auth/lib/mobile-auth-cleanup", () => ({ clearMobileAuthArtifacts: vi.fn() }));

const profile = { nickname: null, hasCompletedOnboarding: true };
const originalAdapter = api.defaults.adapter;

beforeEach(() => {
  document.cookie = "XSRF-TOKEN=mock";
  useAuthStore.getState().signIn("old", profile);
});

afterEach(() => {
  vi.restoreAllMocks();
  api.defaults.adapter = originalAdapter;
  useAuthStore.getState().logout();
});

function rejectUnauthorizedTwice() {
  const attempts = new Map<string, number>();
  api.defaults.adapter = async (config) => {
    const key = config.url ?? "";
    const count = (attempts.get(key) ?? 0) + 1;
    attempts.set(key, count);
    const response = { config, statusText: "", data: {}, headers: new AxiosHeaders() };
    if (count === 1 || (key === "/b" && count === 2)) {
      throw new AxiosError("unauthorized", "401", config, undefined, { ...response, status: 401 });
    }
    return { ...response, status: 200 };
  };
  return attempts;
}

describe("세션 갱신", () => {
  it("동시 401을 한 번 갱신하고 각각 한 번만 재전송한다", async () => {
    const attempts = rejectUnauthorizedTwice();
    const refresh = vi
      .spyOn(webAuthClient, "post")
      .mockResolvedValue({ data: { data: { accessToken: "new" } } });
    const [a, b] = await Promise.allSettled([api.get("/a"), api.get("/b")]);
    expect(Object.fromEntries(attempts)).toEqual({ "/a": 2, "/b": 2 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(a.status).toBe("fulfilled");
    expect(b).toMatchObject({ status: "rejected", reason: { status: 401 } });
  });

  it.each(["logout", "switch"])("갱신 중 %s 이후 응답을 폐기한다", async (operation) => {
    const attempts = rejectUnauthorizedTwice();
    vi.spyOn(webAuthClient, "post").mockImplementation(async () => {
      if (operation === "logout") useAuthStore.getState().logout();
      else useAuthStore.getState().signIn("other", profile);
      return { data: { data: { accessToken: "obsolete" } } } as AxiosResponse;
    });
    await expect(api.get("/a")).rejects.toMatchObject({ status: 401 });
    expect(attempts.get("/a")).toBe(1);
    expect(useAuthStore.getState().accessToken).toBe(operation === "logout" ? null : "other");
  });

  it("모바일 저장소 삭제 실패에도 모든 대기 요청과 세션을 종료한다", async () => {
    rejectUnauthorizedTwice();
    useAuthStore.getState().signIn("old", profile, { channel: "mobile", refreshToken: "refresh" });
    vi.spyOn(mobileAuthApi, "refresh").mockRejectedValue(new Error("expired"));
    vi.mocked(clearMobileAuthArtifacts).mockRejectedValueOnce(new Error("storage"));
    const results = await Promise.allSettled([api.get("/a"), api.get("/b")]);
    for (const result of results)
      expect(result).toMatchObject({ status: "rejected", reason: { status: 401 } });
    expect(useAuthStore.getState().isLoggedIn).toBe(false);
    expect(clearMobileAuthArtifacts).toHaveBeenCalledOnce();
  });
});

it.each([401, 403, 404, 500, undefined])("Query 재시도 정책 (%s)", (status) => {
  const raw = new AxiosError<ApiErrorResponse>("mock");
  if (status) raw.response = { status, data: {} } as AxiosResponse<ApiErrorResponse>;
  for (const error of [raw, normalizeAxiosError(raw)]) {
    expect(retryQueryOnce(1, error)).toBe(false);
    expect(retryQueryOnce(0, error)).toBe(status === 500 || !status);
    expect([0, 1, 2].map((count) => retryQuery(count, error))).toEqual(
      status === 500 || !status ? [true, true, false] : [false, false, false],
    );
  }
});

it.each(["web", "mobile"] as const)(
  "코스 저장 요청의 본문과 인증 헤더를 보존한다 (%s)",
  async (channel) => {
    vi.stubEnv("VITE_AUTH_CHANNEL", channel);
    const body = { courseName: "sample", roomPlaceIds: [3, 2, 1] };
    const send = vi.fn();
    api.defaults.adapter = async (config) => {
      send(
        config.method,
        config.url,
        JSON.parse(config.data),
        config.withCredentials,
        config.headers.get("Authorization"),
        config.headers.get("X-XSRF-TOKEN"),
        config.headers.get("X-Client-Platform"),
      );
      return { config, data: null, status: 200, statusText: "OK", headers: new AxiosHeaders() };
    };
    try {
      await dateCourseApi.saveDateCourse("room", "course", body);
      expect(send).toHaveBeenCalledExactlyOnceWith(
        "post",
        "/v1/rooms/room/date-courses/course/save",
        body,
        channel === "web",
        "Bearer old",
        channel === "web" ? "mock" : undefined,
        channel === "mobile" ? "android" : undefined,
      );
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
