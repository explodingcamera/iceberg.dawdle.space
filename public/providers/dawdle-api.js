export const getDawdleChart = async ({
	provider,
	user,
	mode,
	period,
	selection,
	amount,
	filter,
	exclude = "",
}) => {
	const query = new URLSearchParams({
		provider,
		user,
		amount,
	});
	if (provider === "lastfm") {
		query.set("mode", mode);
		query.set("period", period);
		query.set("include_guests", Boolean(filter));
	} else if (selection) {
		query.set("selection", selection);
	}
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
