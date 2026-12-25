import { afterEach, describe, expect, it, vi } from "vitest";

import { isIPadOrIPhone, shareFile, shareWaiting, useShareReady } from "../src/app/shareOut";

const blob = new Blob(["%PDF-"], { type: "application/pdf" });
const refuse = (name: string) => () => Promise.reject(new DOMException("no", name));
const save = () => shareFile(blob, "a.pdf", "application/pdf");

function pretend(share: ReturnType<typeof vi.fn>, canShare = true) {
  vi.stubGlobal("navigator", { share, canShare: () => canShare });
  return share;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useShareReady.setState({ waiting: null });
});

describe("saving on an iPad", () => {
  it("tells an iPad from a Mac", () => {
    expect(isIPadOrIPhone({ platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
    expect(isIPadOrIPhone({ platform: "iPhone", maxTouchPoints: 5 })).toBe(true);
    expect(isIPadOrIPhone({ platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
    expect(isIPadOrIPhone({ platform: "Win32", maxTouchPoints: 10 })).toBe(false);
  });

  it("shares just the file, with its name", async () => {
    const share = pretend(vi.fn().mockResolvedValue(undefined));
    expect(await save()).toBe("shared");
    expect(Object.keys(share.mock.calls[0][0])).toEqual(["files"]);
    expect(share.mock.calls[0][0].files[0].name).toBe("a.pdf");
  });

  it("knows closing the list from not being able to share", async () => {
    pretend(vi.fn(refuse("AbortError")));
    expect(await save()).toBe("cancelled");
    pretend(vi.fn(refuse("DataError")));
    expect(await save()).toBe("unavailable");
    pretend(vi.fn(), false);
    expect(await save()).toBe("unavailable");
  });

  it("asks for another tap when too long has passed, and can be tried again", async () => {
    pretend(vi.fn().mockImplementationOnce(refuse("NotAllowedError")).mockImplementationOnce(refuse("AbortError")).mockResolvedValue(undefined));
    const saved = save();
    await vi.waitFor(() => expect(useShareReady.getState().waiting?.file.name).toBe("a.pdf"));
    await shareWaiting(); // the list closed without choosing: still there
    expect(useShareReady.getState().waiting).not.toBeNull();
    await shareWaiting();
    expect(await saved).toBe("shared");
    expect(useShareReady.getState().waiting).toBeNull();
  });
});
