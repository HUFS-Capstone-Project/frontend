import { Preferences } from "@capacitor/preferences";

import { authStorage } from "./auth-storage";
import { isAndroidCapacitorApp } from "./capacitor-platform";

const LEGACY_TOKEN = "udidura-mobile-refresh-token";
const EXPIRES_AT = "udidura-mobile-refresh-token-expires-at";

export const mobileRefreshTokenStorage = {
  async getRefreshToken() {
    if (!isAndroidCapacitorApp()) return null;
    const current = await authStorage.get({ key: "refresh" });
    if (current.value) {
      // 암호화 저장 후 원본 삭제 직전에 앱이 종료된 경우도 처리한다.
      await Preferences.remove({ key: LEGACY_TOKEN });
      return current.value;
    }

    const { value } = await Preferences.get({ key: LEGACY_TOKEN });
    if (!value) return null;
    await authStorage.set({ key: "refresh", value });
    const saved = await authStorage.get({ key: "refresh" });
    if (saved.value !== value) throw new Error("Credential migration failed");
    await Preferences.remove({ key: LEGACY_TOKEN });
    return saved.value;
  },

  async getRefreshTokenExpiresAt() {
    const { value } = await Preferences.get({ key: EXPIRES_AT });
    return value || null;
  },

  async setRefreshToken(token: string | null, expiresAt?: string | null) {
    if (!isAndroidCapacitorApp()) return;
    if (!token) {
      const results = await Promise.allSettled([
        authStorage.set({ key: "refresh", value: null }),
        Preferences.remove({ key: LEGACY_TOKEN }),
        Preferences.remove({ key: EXPIRES_AT }),
      ]);
      if (results.some((result) => result.status === "rejected")) {
        throw new Error("Credential removal failed");
      }
      return;
    }
    await authStorage.set({ key: "refresh", value: token });
    await Preferences.remove({ key: LEGACY_TOKEN });
    if (expiresAt !== undefined) {
      if (expiresAt) await Preferences.set({ key: EXPIRES_AT, value: expiresAt });
      else await Preferences.remove({ key: EXPIRES_AT });
    }
  },
};
