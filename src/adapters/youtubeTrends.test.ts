import { afterEach, describe, expect, it, vi } from "vitest";
import { YouTubeTrendSource } from "./youtubeTrends";

afterEach(() => vi.unstubAllEnvs());

describe("YouTube read-only trend source", () => {
  it("imports ranked public videos as sourced live idea signals", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "unit-test-key");
    vi.stubEnv("YOUTUBE_TRENDS_REGION", "bo");
    const fetcher = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({ items: [
      { id: "abc123", snippet: { title: "Popular topic", channelTitle: "Maker" } },
      { id: "bad", snippet: { title: "  " } },
    ] }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const source = new YouTubeTrendSource(fetcher as unknown as typeof fetch);
    const at = new Date("2026-11-30T12:00:00.000Z");
    const trends = await source.fetch(at);

    expect(fetcher).toHaveBeenCalledOnce();
    const url = new URL(fetcher.mock.calls[0][0] as unknown as string);
    expect(url.searchParams.get("chart")).toBe("mostPopular");
    expect(url.searchParams.get("regionCode")).toBe("BO");
    expect(url.searchParams.get("maxResults")).toBe("25");
    expect(trends).toHaveLength(1);
    expect(trends[0]).toMatchObject({
      // One trend per video and region, so a video that stays in the chart is not re-added every day.
      externalId: "BO:abc123",
      ventureKind: "video",
      topic: "Popular topic",
      sourceUrl: "https://www.youtube.com/watch?v=abc123",
      sourceName: "YouTube · Maker · popular chart #1 (BO)",
      confidence: "medium",
    });
    expect(trends[0].risks).toContain("Do not copy");
  });

  it("keeps each video's true chart position when an earlier item is dropped", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "unit-test-key");
    vi.stubEnv("YOUTUBE_TRENDS_REGION", "us");
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ items: [{ id: "untitled", snippet: { title: "" } }, { id: "second", snippet: { title: "Second" } }] })));
    const [only] = await new YouTubeTrendSource(fetcher as unknown as typeof fetch).fetch(new Date());
    expect(only.sourceName).toContain("popular chart #2");
  });

  it("does not echo a non-JSON response body", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "unit-test-key");
    const fetcher = vi.fn(async () => new Response("<html>captive portal secret-page</html>", { status: 200 }));
    await expect(new YouTubeTrendSource(fetcher as unknown as typeof fetch).fetch(new Date())).rejects.toThrow(/^YouTube returned a response that is not valid JSON\.$/);
  });

  it("requires a key and rejects an invalid region without making a request", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    const fetcher = vi.fn();
    await expect(new YouTubeTrendSource(fetcher as unknown as typeof fetch).fetch(new Date())).rejects.toThrow(/YOUTUBE_API_KEY/);
    vi.stubEnv("YOUTUBE_API_KEY", "unit-test-key");
    vi.stubEnv("YOUTUBE_TRENDS_REGION", "USA");
    await expect(new YouTubeTrendSource(fetcher as unknown as typeof fetch).fetch(new Date())).rejects.toThrow(/two-letter/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not expose the API key in platform errors", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "secret-unit-test-key");
    const fetcher = vi.fn(async (_input: RequestInfo | URL) => new Response("quota exceeded", { status: 403 }));
    const source = new YouTubeTrendSource(fetcher as unknown as typeof fetch);
    let failure: unknown;
    try {
      await source.fetch(new Date());
    } catch (error) {
      failure = error;
    }
    expect(String(failure)).toMatch(/HTTP 403/);
    expect(String(failure)).not.toContain("secret-unit-test-key");
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.runIf(process.env.VENTUREOS_LIVE_TRENDS_SMOKE === "1" && Boolean(process.env.YOUTUBE_API_KEY?.trim()))(
    "reads one live YouTube chart page when explicitly enabled",
    async () => {
      const trends = await new YouTubeTrendSource().fetch(new Date());
      expect(trends.length).toBeGreaterThan(0);
      expect(trends.every((trend) => trend.ventureKind === "video" && trend.sourceUrl?.includes("youtube.com/watch?v="))).toBe(true);
    },
  );
});
