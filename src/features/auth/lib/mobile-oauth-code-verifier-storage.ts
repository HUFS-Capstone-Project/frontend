import { Preferences } from "@capacitor/preferences";

import { authStorage } from "./auth-storage";

const LEGACY_VERIFIER = "udidura-mobile-oauth-code-verifier";
const MAX_AGE = 10 * 60_000;

export const mobileOAuthCodeVerifierStorage = {
  removeLegacyVerifier() {
    return Preferences.remove({ key: LEGACY_VERIFIER });
  },

  async takeCodeVerifier(): Promise<string | null> {
    const { value } = await authStorage.get({ key: "verifier" });
    if (!value) return null;
    await this.removeCodeVerifier();
    const record: unknown = JSON.parse(value);
    if (
      !record ||
      typeof record !== "object" ||
      !("created" in record) ||
      typeof record.created !== "number" ||
      !("verifier" in record) ||
      typeof record.verifier !== "string"
    ) {
      return null;
    }
    const age = Date.now() - record.created;
    return age >= 0 && age < MAX_AGE ? record.verifier : null;
  },

  async setCodeVerifier(verifier: string) {
    await authStorage.set({
      key: "verifier",
      value: JSON.stringify({ verifier, created: Date.now() }),
    });
  },

  async removeCodeVerifier() {
    await authStorage.set({ key: "verifier", value: null });
  },
};
