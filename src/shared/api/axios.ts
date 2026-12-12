import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";

import { mobileAuthApi } from "@/features/auth/api/mobile-auth-api";
import { getRuntimeAuthChannel } from "@/features/auth/lib/auth-channel";
import { clearMobileAuthArtifacts } from "@/features/auth/lib/mobile-auth-cleanup";
import { resolveMobileRefreshToken } from "@/features/auth/lib/mobile-refresh-token";
import { mobileRefreshTokenStorage } from "@/features/auth/lib/mobile-refresh-token-storage";
import { applyMobileTokenResponse } from "@/features/auth/lib/mobile-token-response";
import { clearAuthenticatedSessionData } from "@/features/auth/lib/session-cleanup";
import type { TokenResponse } from "@/features/auth/types";
import { API_PATHS } from "@/shared/api/api-paths";
import { normalizeAxiosError } from "@/shared/api/error";
import { appQueryClient } from "@/shared/lib/query-client";
import type { ApiErrorResponse, CommonResponse } from "@/shared/types/api-types";
import { useAuthStore } from "@/store/auth-store";

import { getApiBaseURL } from "./base-url";
import { ensureCsrfCookie, webAuthClient } from "./web-auth-client";

export { type ApiError, isApiError } from "@/shared/api/error";

const hasProdApiEnv = Boolean(import.meta.env.VITE_MOBILE_API_BASE_URL?.trim());

const webUsesRelativeApi = getRuntimeAuthChannel() !== "mobile" && getApiBaseURL() === "/api";

if (import.meta.env.PROD && !hasProdApiEnv && !webUsesRelativeApi) {
  console.warn("[udidura] 프로덕션 빌드에 API base 환경 변수가 없습니다. (모바일 빌드 등)");
}

/** Bearer 주입, 401 발생 시 채널별 refresh 후 1회 재시도 */
export const api = axios.create({
  baseURL: getApiBaseURL(),
  timeout: 25_000,
  withCredentials: getRuntimeAuthChannel() !== "mobile",
  headers: {
    "Content-Type": "application/json",
  },
});

type SessionRequest = InternalAxiosRequestConfig & { _retried?: boolean; _sessionId?: number };

api.interceptors.request.use((config: SessionRequest) => {
  const { accessToken, sessionId } = useAuthStore.getState();
  if (config._sessionId !== undefined && config._sessionId !== sessionId) {
    throw new axios.CanceledError("Session changed");
  }
  config._sessionId = sessionId;
  if (getRuntimeAuthChannel() === "mobile") {
    config.withCredentials = false;
    config.headers["X-Client-Platform"] = "android";
  }
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refresh: { sessionId: number; promise: Promise<void> } | undefined;

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorResponse>) => {
    const config: SessionRequest | undefined = error.config;
    const { sessionId, accessToken, authChannel } = useAuthStore.getState();
    if (
      error.response?.status !== 401 ||
      !config ||
      config._retried ||
      config._sessionId !== sessionId
    ) {
      throw normalizeAxiosError(error);
    }

    config._retried = true;
    // 이미 갱신된 토큰보다 늦게 도착한 401은 현재 토큰으로만 재시도한다.
    if (!accessToken || config.headers.Authorization === `Bearer ${accessToken}`) {
      if (refresh?.sessionId !== sessionId) {
        const promise = refreshSession(sessionId, authChannel).finally(() => {
          if (refresh?.sessionId === sessionId) refresh = undefined;
        });
        refresh = { sessionId, promise };
      }
      try {
        await refresh.promise;
      } catch {
        throw normalizeAxiosError(error);
      }
    }
    if (sessionId !== useAuthStore.getState().sessionId) throw normalizeAxiosError(error);
    return api(config);
  },
);

async function refreshSession(sessionId: number, channel: "web" | "mobile") {
  try {
    if (channel === "mobile") {
      await refreshMobileAccessToken(sessionId);
    } else {
      const token = await refreshWebAccessToken();
      const state = useAuthStore.getState();
      if (state.sessionId === sessionId) state.setAccessToken(token);
    }
  } catch (error) {
    const state = useAuthStore.getState();
    if (state.sessionId === sessionId) {
      state.logout();
      await Promise.allSettled([
        clearAuthenticatedSessionData(appQueryClient),
        channel === "mobile" && clearMobileAuthArtifacts(),
      ]);
    }
    throw error;
  }
}

async function refreshWebAccessToken(): Promise<string> {
  await ensureCsrfCookie();
  const res = await webAuthClient.post<CommonResponse<TokenResponse>>(API_PATHS.auth.refresh);
  return res.data.data.accessToken;
}

async function refreshMobileAccessToken(sessionId: number): Promise<void> {
  const rt = await resolveMobileRefreshToken();
  if (!rt) {
    throw new Error("no mobile refresh token");
  }
  const wrapper = await mobileAuthApi.refresh({ refreshToken: rt });
  const tr = wrapper.data;
  const fallbackRefreshTokenExpiresAt = await mobileRefreshTokenStorage.getRefreshTokenExpiresAt();
  if (useAuthStore.getState().sessionId !== sessionId) return;
  await applyMobileTokenResponse(tr, {
    fallbackRefreshToken: rt,
    fallbackRefreshTokenExpiresAt,
  });
}
