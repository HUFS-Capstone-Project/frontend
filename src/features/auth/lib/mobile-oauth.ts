import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";

import { isAndroidCapacitorApp } from "@/features/auth/lib/capacitor-platform";
import { clearMobileAuthArtifacts } from "@/features/auth/lib/mobile-auth-cleanup";
import { completeMobileLoginAfterExchange } from "@/features/auth/lib/mobile-login";
import { mobileOAuthCodeVerifierStorage } from "@/features/auth/lib/mobile-oauth-code-verifier-storage";
import { setMobileOAuthUserError } from "@/features/auth/lib/mobile-oauth-error";
import { generateCodeChallenge, generateCodeVerifier } from "@/features/auth/lib/mobile-oauth-pkce";
import { clearAuthenticatedSessionData } from "@/features/auth/lib/session-cleanup";
import { APP_ROUTES } from "@/shared/config/routes";
import { appQueryClient } from "@/shared/lib/query-client";
import { useAuthStore } from "@/store/auth-store";

const MOBILE_CALLBACK_PROTOCOL = "udidura:";
const MOBILE_CALLBACK_HOST = "auth";
const MOBILE_CALLBACK_PATH = "/callback";
const GOOGLE_OAUTH_PATH = "/oauth2/authorization/google";

type RegisterMobileOAuthCallbackOptions = {
  navigate: (path: string) => void | Promise<void>;
};

let callbackListenerRegistered = false;
let callbackInFlight = false;
let cancelTimer: ReturnType<typeof setTimeout> | undefined;

export async function startAndroidGoogleOAuthLogin(): Promise<void> {
  if (!isAndroidCapacitorApp()) {
    throw new Error("Android Capacitor runtime is required for mobile OAuth login");
  }

  clearTimeout(cancelTimer);
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  const loginUrl = buildAndroidGoogleOAuthUrl(codeChallenge);

  await mobileOAuthCodeVerifierStorage.setCodeVerifier(codeVerifier);

  try {
    await Browser.open({ url: loginUrl });
  } catch (error) {
    await mobileOAuthCodeVerifierStorage.removeCodeVerifier();
    throw error;
  }
}

export function registerMobileOAuthCallbackHandler(
  options: RegisterMobileOAuthCallbackOptions,
): void {
  if (!isAndroidCapacitorApp() || callbackListenerRegistered) {
    return;
  }

  callbackListenerRegistered = true;
  void mobileOAuthCodeVerifierStorage.removeLegacyVerifier().catch(() => {
    console.warn("[udidura] Legacy PKCE cleanup failed");
  });

  // Android에서 탭 닫힘과 딥링크 이벤트가 연이어 도착할 수 있다.
  void Browser.addListener("browserFinished", () => {
    if (callbackInFlight) return;
    clearTimeout(cancelTimer);
    cancelTimer = setTimeout(() => {
      void mobileOAuthCodeVerifierStorage.removeCodeVerifier().catch(() => {
        console.warn("[udidura] PKCE cleanup failed");
      });
    }, 1500);
  });

  const handleCallback = async (event: { url: string }) => {
    let callbackUrl: URL;

    try {
      callbackUrl = new URL(event.url);
    } catch {
      return;
    }

    if (
      !isMobileOAuthCallback(callbackUrl) ||
      callbackInFlight ||
      useAuthStore.getState().isLoggedIn
    ) {
      return;
    }

    clearTimeout(cancelTimer);
    callbackInFlight = true;
    const { sessionId } = useAuthStore.getState();
    try {
      const codeVerifier = await mobileOAuthCodeVerifierStorage.takeCodeVerifier();
      if (!codeVerifier) return;
      await closeBrowserQuietly();
      if (sessionId !== useAuthStore.getState().sessionId) return;
      const code = callbackUrl.searchParams.get("code");
      if (!code || callbackUrl.searchParams.has("error")) throw new Error("OAuth failed");

      await completeMobileLoginAfterExchange({ code, codeVerifier });

      const destination = useAuthStore.getState().hasCompletedOnboarding
        ? APP_ROUTES.room
        : APP_ROUTES.onboardingNickname;
      await options.navigate(destination);
    } catch {
      if (sessionId !== useAuthStore.getState().sessionId) return;
      useAuthStore.getState().logout();
      await Promise.allSettled([
        clearMobileAuthArtifacts(),
        clearAuthenticatedSessionData(appQueryClient),
      ]);
      setMobileOAuthUserError();
      await options.navigate(APP_ROUTES.login);
    } finally {
      callbackInFlight = false;
    }
  };

  void App.addListener("appUrlOpen", handleCallback);
  // 외부 브라우저 사용 중 OS가 앱 프로세스를 종료한 경우에도 콜백을 복원한다.
  void App.getLaunchUrl()
    .then((launch) => launch && handleCallback(launch))
    .catch(() => console.warn("[udidura] Unable to read login callback"));
}

function buildAndroidGoogleOAuthUrl(codeChallenge: string): string {
  const baseUrl = resolveMobileGoogleOAuthBaseUrl();
  if (!baseUrl) {
    throw new Error("VITE_MOBILE_API_BASE_URL or VITE_MOBILE_GOOGLE_LOGIN_URL is required");
  }

  const url = new URL(baseUrl);
  url.searchParams.set("client", "app");
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  return url.toString();
}

function resolveMobileGoogleOAuthBaseUrl(): string | null {
  const configuredLoginUrl = normalizeAbsoluteUrl(import.meta.env.VITE_MOBILE_GOOGLE_LOGIN_URL);
  if (configuredLoginUrl) return configuredLoginUrl;

  const apiBaseUrl = normalizeAbsoluteUrl(import.meta.env.VITE_MOBILE_API_BASE_URL);
  if (!apiBaseUrl) return null;

  const url = new URL(apiBaseUrl);
  url.pathname = stripTrailingApiSegment(url.pathname) + GOOGLE_OAUTH_PATH;
  url.search = "";
  url.hash = "";
  return url.toString();
}

function normalizeAbsoluteUrl(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;

  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function stripTrailingApiSegment(pathname: string): string {
  return pathname.replace(/\/api\/?$/, "").replace(/\/$/, "");
}

function isMobileOAuthCallback(url: URL): boolean {
  return (
    url.protocol === MOBILE_CALLBACK_PROTOCOL &&
    url.host === MOBILE_CALLBACK_HOST &&
    url.pathname === MOBILE_CALLBACK_PATH
  );
}

async function closeBrowserQuietly(): Promise<void> {
  try {
    await Browser.close();
  } catch {
    // Browser may already be closed after the app is resumed by the deep link.
  }
}
