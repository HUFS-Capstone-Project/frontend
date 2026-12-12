export function validateOriginalUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "링크를 입력해 주세요";
  try {
    const { protocol } = new URL(trimmed);
    if (protocol !== "http:" && protocol !== "https:") return "http/https 링크만 등록할 수 있어요";
    return null;
  } catch {
    return "올바른 링크 형식이 아니에요";
  }
}
