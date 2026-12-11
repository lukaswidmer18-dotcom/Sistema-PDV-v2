import { afterEach, describe, expect, it, vi } from "vitest";
import { requestJson } from "../src/api-client";

afterEach(() => vi.unstubAllGlobals());

describe("requestJson", () => {
  it("shares concurrent identical GET requests", async () => {
    let finish!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => { finish = resolve; });
    const fetchMock = vi.fn(() => response);
    vi.stubGlobal("fetch", fetchMock);

    const first = requestJson<{ count: number }>("/api/deduplicated");
    const second = requestJson<{ count: number }>("/api/deduplicated");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    finish(new Response(JSON.stringify({ count: 7 }), { headers: { "Content-Type": "application/json" } }));
    await expect(Promise.all([first, second])).resolves.toEqual([{ count: 7 }, { count: 7 }]);
  });

  it("does not cache completed GET responses", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ count: 1 })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ count: 2 })));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson<{ count: number }>("/api/fresh")).resolves.toEqual({ count: 1 });
    await expect(requestJson<{ count: number }>("/api/fresh")).resolves.toEqual({ count: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
