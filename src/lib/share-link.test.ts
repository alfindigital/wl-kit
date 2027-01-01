import { describe, expect, it } from "vitest";
import LZString from "lz-string";
import { readSharePayload, sharePayloadKey } from "./share-link";

describe("share-link payload consumption", () => {
  it("applies tickers once, not again when format, prefix or sort changes", () => {
    const link = { t: "BBCA,BBRI", s: "asc", p: "IDX:" };
    const first = readSharePayload(link, null);
    expect(first.input).toBe("BBCA\nBBRI");
    for (const settings of [{ f: "plain" }, { p: "BINANCE:" }, { s: "desc" }]) {
      const repeated = readSharePayload({ ...link, ...settings }, first.payload);
      expect(repeated.input).toBeUndefined();
    }
  });

  it("leaves edited session input intact after the link is consumed", () => {
    const first = readSharePayload({ t: "BBCA,BBRI" }, null);
    const edited = `${first.input}\nTLKM`;
    const consumed = readSharePayload({}, first.payload);
    expect(consumed.payload).toBeNull();
    expect(consumed.input ?? edited).toBe("BBCA\nBBRI\nTLKM");
    expect(sharePayloadKey({})).toBeNull(); // Reload now restores the session.
  });

  it("does not replace a loaded saved list with the previous link", () => {
    const link = { t: "BBCA,BBRI" };
    const first = readSharePayload(link, null);
    expect(readSharePayload(link, first.payload).input ?? "ANTM\nBUMI").toBe("ANTM\nBUMI");
    expect(readSharePayload({}, first.payload).input).toBeUndefined();
  });

  it("accepts a second distinct share link in the same tab", () => {
    const first = readSharePayload({ t: "BBCA,BBRI" }, null);
    expect(readSharePayload({ t: "TLKM,ANTM" }, first.payload).input).toBe("TLKM\nANTM");
  });

  it("accepts the same link again after it was consumed", () => {
    const link = { t: "BBCA,BBRI" };
    const first = readSharePayload(link, null);
    const consumed = readSharePayload({}, first.payload);
    expect(readSharePayload(link, consumed.payload).input).toBe("BBCA\nBBRI");
  });

  it("gives compressed links precedence over both session input and t", () => {
    const c = LZString.compressToEncodedURIComponent("TLKM,ANTM");
    const link = { c, t: "BBCA,BBRI" };
    expect(sharePayloadKey(link)).toBe(`c:${c}`); // Prevents session restore.
    expect(readSharePayload(link, null).input).toBe("TLKM\nANTM");
    expect(readSharePayload({ c }, null).input).toBe("TLKM\nANTM");
  });

  it("does not apply malformed compressed input", () => {
    expect(readSharePayload({ c: "!" }, null).input).toBeUndefined();
  });
});
