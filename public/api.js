import { getAniListChart } from "./providers/anilist.js?v=8";
import { getDawdleChart } from "./providers/dawdle-api.js";
import { getListenBrainzChart } from "./providers/listenbrainz.js";

export const getData = async (options) => {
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
