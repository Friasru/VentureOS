import type { TrendInput, TrendSource } from "./index";
import { youtubeAccessToken, youtubeConfig } from "./youtube";

/** Live trend research works with a read-only API key, or with the YouTube sign-in (youtube.readonly scope). */
export const youtubeTrendsAvailable = () => Boolean(process.env.YOUTUBE_API_KEY?.trim()) || youtubeConfig().configured;

type YouTubeVideosListResponse = {
  items?: Array<{
    id?: string;
    snippet?: { title?: string; channelTitle?: string };
  }>;
};

function regionCode() {
  const value = (process.env.YOUTUBE_TRENDS_REGION || "US").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(value)) throw new Error("YOUTUBE_TRENDS_REGION must be a two-letter country code, such as US or BO.");
  return value;
}

/** Read-only public popularity signals from YouTube's documented mostPopular chart. */
export class YouTubeTrendSource implements TrendSource {
  key = "youtube_trends";
  name = "YouTube popular video chart";
  mode = "live" as const;

  constructor(private fetchImpl: typeof fetch = fetch) {}

  async fetch(now: Date): Promise<TrendInput[]> {
    const apiKey = process.env.YOUTUBE_API_KEY?.trim();
    // Without a key, use the YouTube sign-in's read-only scope (token in a header, never in the URL).
    const bearer = apiKey ? null : youtubeConfig().configured ? await youtubeAccessToken(youtubeConfig(), this.fetchImpl).catch(() => null) : null;
    if (!apiKey && !bearer) throw new Error(youtubeConfig().configured ? "The YouTube sign-in was refused; run npm run youtube:auth again." : "YOUTUBE_API_KEY is not set and YouTube is not signed in.");

    const region = regionCode();
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.search = new URLSearchParams({
      part: "snippet",
      chart: "mostPopular",
      regionCode: region,
      maxResults: "25",
      ...(apiKey ? { key: apiKey } : {}),
    }).toString();
    let response: Response;
    try {
      response = await this.fetchImpl(url, { method: "GET", headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined, signal: AbortSignal.timeout(15_000) });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      throw new Error(name === "TimeoutError" || name === "AbortError"
        ? "YouTube trend request timed out after 15 seconds."
        : "YouTube trend request could not reach the API. Check the network connection.");
    }
    if (!response.ok) {
      // Never include the request URL or response body; the URL contains the API key.
      throw new Error(`YouTube trend request failed with HTTP ${response.status}. Check the API key, enabled API and daily quota.`);
    }

    let data: YouTubeVideosListResponse;
    try {
      data = (await response.json()) as YouTubeVideosListResponse;
    } catch {
      // A parse error would quote the body; keep the message fixed.
      throw new Error("YouTube returned a response that is not valid JSON.");
    }
    // Keep each item's real chart position before dropping unusable items, so the stored rank is true.
    const items = (data.items ?? [])
      .map((item, index) => ({ item, rank: index + 1 }))
      .filter(({ item }) => Boolean(item.id?.trim() && item.snippet?.title?.trim()));
    if (!items.length) throw new Error("YouTube returned no valid items for the mostPopular chart.");

    const observedAt = now.toISOString();
    return items.map(({ item, rank }) => {
      const videoId = item.id!.trim();
      const title = item.snippet!.title!.trim().slice(0, 180);
      const channel = item.snippet!.channelTitle?.trim() || "Unknown channel";
      return {
        // One trend per video and region: a video that stays in the chart is refreshed, not re-added daily.
        externalId: `${region}:${videoId}`,
        ventureKind: "video" as const,
        topic: title,
        sourceName: `YouTube · ${channel} · popular chart #${rank} (${region})`,
        sourceUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        observedAt,
        ventureFit: "Short-video studio: inspect the topic or format, then make an original short-form interpretation. The source video may be long-form.",
        confidence: rank <= 10 ? "medium" as const : "low" as const,
        confidenceNote: `Ranked ${rank} in YouTube's general mostPopular chart for ${region} at the time of import. This is one snapshot, not growth, short-form performance or a forecast.`,
        interpretation: "A popular video is a topic signal to investigate. Its ranking does not establish why it is popular or whether a new short will perform.",
        suggestedExperiment: "Create one original short that uses the broad topic or format without reusing the source's footage, script, branding or music; compare retention and follows with recent posts.",
        risks: "The chart mixes formats and categories. Do not copy the source video; verify factual claims and music or image rights before any upload.",
      };
    });
  }
}
