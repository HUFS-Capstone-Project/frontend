import { mobileAuthApi } from "@/features/auth/api/mobile-auth-api";
import { applyMobileTokenResponse } from "@/features/auth/lib/mobile-token-response";
import { clearAuthenticatedSessionData } from "@/features/auth/lib/session-cleanup";
import { usersApi } from "@/features/users";
import { appQueryClient } from "@/shared/lib/query-client";
import { useAuthStore } from "@/store/auth-store";

/**
 * Completes mobile OAuth exchange and verifies profile state through /users/me.
 */
export async function completeMobileLoginAfterExchange(params: {
  code: string;
  codeVerifier: string;
}): Promise<void> {
  const { sessionId } = useAuthStore.getState();
  function ensureCurrent() {
    if (sessionId !== useAuthStore.getState().sessionId) throw new Error("Session changed");
  }
  const common = await mobileAuthApi.exchange(params);
  const tr = common.data;

  ensureCurrent();
  await clearAuthenticatedSessionData(appQueryClient);
  ensureCurrent();
  await applyMobileTokenResponse(tr);

  ensureCurrent();
  const me = await usersApi.getMe();

  ensureCurrent();
  useAuthStore.getState().signIn(
    tr.accessToken,
    {
      nickname: me.nickname,
      hasCompletedOnboarding: me.onboardingCompleted,
    },
    {
      channel: "mobile",
      accessTokenExpiresAt: tr.accessTokenExpiresAt ?? null,
      refreshToken: tr.refreshToken ?? null,
      refreshTokenExpiresAt: tr.refreshTokenExpiresAt ?? null,
    },
  );
}
