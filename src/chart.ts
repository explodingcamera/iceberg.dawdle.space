import type { ChartEntry, PopularEntry } from "./types";

export const createExclusionFilter = (exclude: string) => {
	const exclusions = exclude.split("\n").flatMap((line) => {
		const rule = line.trim();
		const exact =
			rule.length >= 2 && rule.startsWith('"') && rule.endsWith('"');
		const text = (exact ? rule.slice(1, -1).trim() : rule).toLowerCase();
		return text ? [{ text, exact }] : [];
	});

	return (name: string) => {
		if (exclusions.length === 0) return false;
		const normalized = name.trim().toLowerCase();
		return exclusions.some(({ text, exact }) =>
			exact ? normalized === text : normalized.includes(text),
		);
	};
};

export const rankByPopularity = (entries: PopularEntry[]): ChartEntry[] => {
	if (entries.length === 0) return [];
	entries.sort((a, b) => a.popularity - b.popularity).reverse();
	const min = entries[entries.length - 1].popularity;
	const range = entries[0].popularity - min;

	return entries.map(({ label, popularity, url }, index) => {
		const rank = entries.length === 1 ? 0 : index / (entries.length - 1);
		const obscurity = range === 0 ? rank : 1 - (popularity - min) / range;
		return {
			label,
			tier: Math.round(rank * 6 * 0.75 + obscurity * 6 * 0.25),
			url,
		};
	});
};
