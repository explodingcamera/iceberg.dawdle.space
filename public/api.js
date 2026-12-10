import { getAniListChart } from "./providers/anilist.js?v=8";
import { getLastFmChart } from "./providers/lastfm.js?v=2";
import { getListenBrainzChart } from "./providers/listenbrainz.js";

export const getData = async (options) => {
	switch (options.provider ?? "lastfm") {
		case "lastfm":
			return getLastFmChart(options);
		case "listenbrainz":
			return getListenBrainzChart(options);
		case "anilist":
			return getAniListChart(options);
		default:
			throw new Error("Unknown chart source");
	}
};
