import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { authApi } from "@/features/auth/api/auth-api";
import { mobileAuthApi } from "@/features/auth/api/mobile-auth-api";
import { webAuthApi } from "@/features/auth/api/web-auth-api";
import { clearMobileAuthArtifacts } from "@/features/auth/lib/mobile-auth-cleanup";
import { resolveMobileRefreshToken } from "@/features/auth/lib/mobile-refresh-token";
import { clearAuthenticatedSessionData } from "@/features/auth/lib/session-cleanup";
import { APP_ROUTES } from "@/shared/config/routes";
import { useAuthStore } from "@/store/auth-store";

export function useLogout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const endSession = useCallback(
    async (all: boolean) => {
      const { sessionId, authChannel, logout } = useAuthStore.getState();
      try {
        if (all) await authApi.logoutAll();
        else if (authChannel === "mobile") {
          const rt = await resolveMobileRefreshToken();
          if (rt) await mobileAuthApi.logout({ refreshToken: rt });
        } else {
          await webAuthApi.logout();
        }
      } catch {
        // 서버에 연결할 수 없어도 기기의 세션은 종료한다.
      }
      if (useAuthStore.getState().sessionId !== sessionId) return;
      logout();
      await Promise.allSettled([
        clearAuthenticatedSessionData(queryClient),
        authChannel === "mobile" && clearMobileAuthArtifacts(),
      ]);
      if (!useAuthStore.getState().isLoggedIn) navigate(APP_ROUTES.root, { replace: true });
    },
    [navigate, queryClient],
  );

  const handleLogout = useCallback(() => endSession(false), [endSession]);
  const handleLogoutAll = useCallback(() => endSession(true), [endSession]);
  return { handleLogout, handleLogoutAll };
}
