import { expect, it } from "vitest";

import { extractFirstHttpUrl } from "@/features/share-intent/shared-link-storage";

import { validateOriginalUrl } from "./http-url";

it.each(["https://example.org/a?x=1", "http://example.org/a#b"])(
  "공유된 웹 링크를 보존한다 (%s)",
  (url) => {
    expect(extractFirstHttpUrl("장소 (" + url + ")")).toBe(url);
    expect(validateOriginalUrl(url)).toBeNull();
  },
);

it.each(["", "http://", "file:///example", "data:text/plain,example", "udidura://auth/callback"])(
  "잘못된 원본 링크를 거부한다 (%s)",
  (url) => {
    expect(validateOriginalUrl(url)).toBeTruthy();
    expect(extractFirstHttpUrl(url)).toBeNull();
  },
);
