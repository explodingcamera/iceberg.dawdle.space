import { getListenBrainzChart } from "./listenbrainz.js";

export const getData = async ({
	provider = "lastfm",
	user,
	mode,
	period,
	amount,
	filter,
	exclude = "",
}) => {
	if (provider === "listenbrainz") {
		return getListenBrainzChart({
			user,
			mode,
			period,
			amount,
			filter,
			exclude,
		});
	}
	const query = new URLSearchParams({
		provider,
		user,
		mode,
		period,
		amount,
		include_guests: Boolean(filter),
	});
	if (exclude.trim()) query.set("exclude", exclude);
	const response = await fetch(`/api?${query}`);
	const data = await response.json().catch(() => null);
	if (!response.ok) {
		throw new Error(data?.message ?? "The chart service is unavailable");
	}
	if (
		!Array.isArray(data) ||
		!data.every(
			(entry) =>
				typeof entry?.label === "string" &&
				Number.isInteger(entry.tier) &&
				typeof entry.url === "string",
		)
	) {
		throw new Error("The chart service returned an invalid response");
	}
	if (data.length === 0) {
		throw new Error("No matching results for these settings");
	}
	return data;
};
