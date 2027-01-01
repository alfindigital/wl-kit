import LZString from "lz-string";

type SharePayload = { t?: string; c?: string };

export function sharePayloadKey({ t, c }: SharePayload): string | null {
  if (c) return `c:${c}`;
  if (t) return `t:${t}`;
  return null;
}

// Only a new payload may replace the input. Presentation params do not participate.
export function readSharePayload(search: SharePayload, previousPayload: string | null) {
  const payload = sharePayloadKey(search);
  if (!payload || payload === previousPayload) return { payload };
  try {
    const decoded = search.c ? LZString.decompressFromEncodedURIComponent(search.c) : search.t;
    return decoded ? { payload, input: decoded.replace(/,/g, "\n") } : { payload };
  } catch {
    return { payload };
  }
}
