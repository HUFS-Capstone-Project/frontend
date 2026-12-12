import { registerPlugin } from "@capacitor/core";

type CredentialKey = "refresh" | "verifier";

export const authStorage = registerPlugin<{
  get(options: { key: CredentialKey }): Promise<{ value?: string }>;
  set(options: { key: CredentialKey; value: string | null }): Promise<void>;
}>("AuthStorage");
