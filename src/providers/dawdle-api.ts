import type { ChartEntry, ChartOptions } from "../types";

export const getDawdleChart = async ({
	provider,
	user,
	mode,
	period,
	selection,
	amount,
	filter,
	exclude = "",
}: ChartOptions & { provider: string }): Promise<ChartEntry[]> => {
	const query = new URLSearchParams({
		provider,
		user,
		amount,
	});
	if (provider === "lastfm") {
		query.set("mode", mode);
		query.set("period", period);
		query.set("include_guests", String(Boolean(filter)));
	} else if (selection) {
		query.set("selection", selection);
	}
	if (exclude.trim()) query.set("exclude", exclude);
	const response = await fetch(`/api?${query}`, {
		signal: AbortSignal.timeout(30_000),
	}).catch(() => {
		throw new Error("Couldn’t reach the chart service. Please try again");
	});
	const data: unknown = await response.json().catch(() => null);
	if (!response.ok) {
		const message =
			data &&
			typeof data === "object" &&
			"message" in data &&
			typeof data.message === "string"
				? data.message
				: "The chart service is unavailable";
		throw new Error(message);
	}
	if (
		!Array.isArray(data) ||
		!data.every(
			(entry: unknown): entry is ChartEntry =>
				entry !== null &&
				typeof entry === "object" &&
				"label" in entry &&
				typeof entry.label === "string" &&
				"tier" in entry &&
				Number.isInteger(entry.tier) &&
				"url" in entry &&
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
