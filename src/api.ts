import { getAniListChart } from "./providers/anilist";
import { getDawdleChart } from "./providers/dawdle-api";
import { getListenBrainzChart } from "./providers/listenbrainz";
import type { ChartEntry, ChartOptions } from "./types";

export const getData = async (options: ChartOptions): Promise<ChartEntry[]> => {
	const provider = options.provider ?? "lastfm";
	switch (provider) {
		case "lastfm":
		case "steam":
			return getDawdleChart({ ...options, provider });
		case "listenbrainz":
			return getListenBrainzChart(options);
		case "anilist":
			return getAniListChart(options);
		default:
			throw new Error("Unknown chart source");
	}
};
