export interface AniListDate {
	year?: number | null;
	month?: number | null;
	day?: number | null;
}

export interface AniListTitle {
	romaji?: string | null;
	english?: string | null;
	native?: string | null;
	userPreferred?: string | null;
}

interface MediaReference {
	id: number;
	format: string | null;
}

export interface AniListMedia extends MediaReference {
	title?: AniListTitle | null;
	synonyms?: (string | null)[] | null;
	relations?: {
		edges?:
			| ({ relationType: string; node?: MediaReference | null } | null)[]
			| null;
	} | null;
}

const seriesFormats = new Set<string | null>([
	"TV",
	"TV_SHORT",
	"ONA",
	"SPECIAL",
]);
const bridgeFormats = new Set<string | null>(["MOVIE", "OVA"]);
const seasonSuffix =
	/(?:[\s:–—-]+(?:(?:the\s+)?(?:final|last|second|third|fourth|\d+(?:st|nd|rd|th))\s+season\b|(?:season|part|cour)\s*\.?\s*\d+\b)|\s*第[\d一二三四五六七八九十]+[期季部]).*$/i;

export const dateKey = (date?: AniListDate | null) =>
	date?.year
		? date.year * 10000 + (date.month ?? 0) * 100 + (date.day ?? 0)
		: 0;

const seasonNames = ({ title, synonyms }: AniListMedia) => {
	const names = new Map<string, boolean>();
	const primaryTitles = [title?.romaji, title?.english, title?.native];
	for (const [index, rawTitle] of [
		...primaryTitles,
		...(synonyms ?? []),
	].entries()) {
		if (!rawTitle) continue;
		const name = rawTitle.normalize("NFKC").trim();
		const base = name.replace(seasonSuffix, "").trim();
		const hasSeasonSuffix = base !== name;
		if (!hasSeasonSuffix && index >= primaryTitles.length) continue;
		const key = base
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, " ")
			.trim();
		if (key) names.set(key, Boolean(names.get(key) || hasSeasonSuffix));
	}
	return names;
};

const prequelsOf = (media?: AniListMedia | null) =>
	(media?.relations?.edges ?? []).flatMap((edge) =>
		edge?.relationType === "PREQUEL" && edge.node ? [edge.node] : [],
	);

export const findAnimeSeries = async (
	entries: { media: AniListMedia }[],
	fetchCatalog: (ids: number[]) => Promise<AniListMedia[]>,
) => {
	const mediaList = entries.map(({ media }) => media);
	const catalog = new Map<number, AniListMedia | null>(
		mediaList.map((media) => [media.id, media]),
	);
	const candidates = mediaList.filter(
		(media) =>
			seriesFormats.has(media.format) &&
			[...seasonNames(media).values()].some(Boolean),
	);
	const loadCatalog = async (ids: number[]) => {
		const missing = [...new Set(ids)].filter((id) => !catalog.has(id));
		for (let start = 0; start < missing.length; start += 50) {
			const batch = missing.slice(start, start + 50);
			for (const id of batch) catalog.set(id, null);
			for (const media of await fetchCatalog(batch)) {
				catalog.set(media.id, media);
			}
		}
	};

	const previous = new Map<number, AniListMedia | undefined>();
	let pending = candidates;
	while (pending.length > 0) {
		const related = pending.flatMap(prequelsOf);
		await loadCatalog(
			related
				.filter(
					({ format }) =>
						seriesFormats.has(format) || bridgeFormats.has(format),
				)
				.map(({ id }) => id),
		);
		// A film or OVA can connect seasons without becoming part of the chart entry.
		const bridgePrequels = related
			.filter(({ format }) => bridgeFormats.has(format))
			.flatMap(({ id }) => prequelsOf(catalog.get(id)));
		await loadCatalog(
			bridgePrequels
				.filter(({ format }) => seriesFormats.has(format))
				.map(({ id }) => id),
		);

		const next = new Map<number, AniListMedia>();
		for (const media of pending) {
			const names = seasonNames(media);
			const prequels = prequelsOf(media).flatMap((prequel) =>
				bridgeFormats.has(prequel.format)
					? prequelsOf(catalog.get(prequel.id))
					: [prequel],
			);
			const matches = new Map<number, AniListMedia>();
			for (const { id, format } of prequels) {
				const prequel = catalog.get(id);
				if (!prequel || !seriesFormats.has(format)) continue;
				const earlierNames = seasonNames(prequel);
				if (
					[...names].some(([key, marked]) => marked && earlierNames.has(key))
				) {
					matches.set(id, prequel);
				}
			}
			const earlier =
				matches.size === 1 ? matches.values().next().value : undefined;
			previous.set(media.id, earlier);
			if (earlier && [...seasonNames(earlier).values()].some(Boolean)) {
				next.set(earlier.id, earlier);
			}
		}
		pending = [...next.values()].filter(({ id }) => !previous.has(id));
	}

	const seriesById = new Map<number, AniListMedia>();
	for (const media of candidates) {
		let root = media;
		const visited = new Set<number>();
		let earlier = previous.get(root.id);
		while (earlier && !visited.has(root.id)) {
			visited.add(root.id);
			root = earlier;
			earlier = previous.get(root.id);
		}
		if (root.id !== media.id && !visited.has(root.id)) {
			seriesById.set(media.id, root);
		}
	}
	return seriesById;
};
