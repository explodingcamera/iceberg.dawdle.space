import { createExclusionFilter, rankByPopularity } from "../chart";
import type { ChartOptions, PopularEntry } from "../types";
import {
	type AniListDate,
	type AniListMedia,
	type AniListTitle,
	dateKey,
	findAnimeSeries,
} from "./anilist-series";

interface ListEntry {
	status: string;
	score?: number | null;
	completedAt?: AniListDate | null;
	updatedAt?: number | null;
	media?: (AniListMedia & { popularity: number | null }) | null;
}

interface ListData {
	MediaListCollection?: {
		hasNextChunk: boolean;
		lists: ({ entries?: (ListEntry | null)[] | null } | null)[];
	} | null;
}

interface CatalogData {
	Page?: { media?: AniListMedia[] | null } | null;
}

const query = `
	query ($user: String!, $type: MediaType!, $chunk: Int!, $groupSeasons: Boolean!) {
		MediaListCollection(userName: $user, type: $type, chunk: $chunk, perChunk: 500, status: COMPLETED) {
			hasNextChunk
			lists {
				entries {
					status
					score
					completedAt { year month day }
					updatedAt
					media {
						id
						title { romaji english native userPreferred }
						format
						popularity
						synonyms @include(if: $groupSeasons)
						relations @include(if: $groupSeasons) {
							edges { relationType node { id format } }
						}
					}
				}
			}
		}
	}
`;

const catalogQuery = `
	query ($ids: [Int!]!) {
		Page(perPage: 50) {
			media(id_in: $ids, type: ANIME) {
				id
				format
				title { romaji english native userPreferred }
				synonyms
				relations {
					edges { relationType node { id format } }
				}
			}
		}
	}
`;

const request = async <Data>(
	query: string,
	variables: Record<string, string | number | boolean | number[]>,
) => {
	const response = await fetch("https://graphql.anilist.co", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ query, variables }),
		signal: AbortSignal.timeout(8000),
	}).catch(() => {
		throw new Error("Couldn’t reach AniList. Please try again");
	});
	const result: {
		data?: Data | null;
		errors?: ({ status?: number } | null)[];
	} | null = await response.json().catch(() => null);
	const errors = Array.isArray(result?.errors) ? result.errors : [];
	const hasStatus = (status: number) =>
		response.status === status ||
		errors.some((error) => error?.status === status);
	if (hasStatus(429))
		throw new Error("AniList is rate limiting requests. Try again in a minute");
	if (errors.some((error) => error?.status === 403 || error?.status === 404))
		throw new Error("AniList user not found or their list is private");
	if (!response.ok || errors.length)
		throw new Error("AniList is temporarily unavailable");

	return result?.data;
};

export const getAniListChart = async ({
	user,
	mode,
	amount,
	selection,
	exclude = "",
	title_language,
	separate_seasons,
	include_movies,
	include_specials,
	include_ovas,
}: ChartOptions) => {
	user = user.trim();
	if (!user) throw new Error("Enter an AniList username");

	const type = mode.toUpperCase();
	const limit = Number(amount);
	const isExcluded = createExclusionFilter(exclude);
	const groupSeasons = type === "ANIME" && !separate_seasons;
	const hiddenFormats = new Set<string | null>();
	if (type === "ANIME") {
		if (!include_movies) hiddenFormats.add("MOVIE");
		if (!include_specials) hiddenFormats.add("SPECIAL");
		if (!include_ovas) hiddenFormats.add("OVA");
	}
	const completed = new Map<
		number,
		ListEntry & { media: AniListMedia & { popularity: number } }
	>();
	const preferredLanguage =
		title_language === "english" || title_language === "native"
			? title_language
			: "romaji";
	const localizedTitle = (title?: AniListTitle | null) =>
		title?.[preferredLanguage] || title?.romaji || title?.userPreferred || "";

	for (let chunk = 1; ; chunk += 1) {
		const data = await request<ListData>(query, {
			user,
			type,
			chunk,
			groupSeasons,
		});
		const { lists, hasNextChunk } = data?.MediaListCollection ?? {};
		if (!Array.isArray(lists) || typeof hasNextChunk !== "boolean") {
			throw new Error("AniList returned an invalid list");
		}
		for (const list of lists) {
			for (const entry of list?.entries ?? []) {
				const media = entry?.media;
				if (
					entry?.status !== "COMPLETED" ||
					!media ||
					!Number.isInteger(media.id) ||
					typeof media.popularity !== "number" ||
					!Number.isInteger(media.popularity) ||
					!localizedTitle(media.title).trim()
				)
					continue;
				completed.set(media.id, {
					...entry,
					media: { ...media, popularity: media.popularity },
				});
			}
		}
		if (!hasNextChunk) break;
	}

	const selected = [...completed.values()].sort((a, b) => {
		const score = selection === "recent" ? 0 : (b.score ?? 0) - (a.score ?? 0);
		return (
			score ||
			dateKey(b.completedAt) - dateKey(a.completedAt) ||
			(b.updatedAt ?? 0) - (a.updatedAt ?? 0) ||
			a.media.id - b.media.id
		);
	});
	const seriesById = groupSeasons
		? await findAnimeSeries(selected, async (ids) => {
				const data = await request<CatalogData>(catalogQuery, { ids });
				if (!Array.isArray(data?.Page?.media))
					throw new Error("AniList returned invalid season relationships");
				return data.Page.media;
			})
		: new Map<number, AniListMedia>();
	const entries = new Map<number, PopularEntry>();
	for (const { media } of selected) {
		if (hiddenFormats.has(media.format)) continue;
		const title = localizedTitle(media.title);
		const series = seriesById.get(media.id);
		const id = series?.id ?? media.id;
		const label = localizedTitle(series?.title) || title;
		if (isExcluded(title) || isExcluded(label)) continue;

		const existing = entries.get(id);
		if (existing) {
			existing.popularity = Math.max(existing.popularity, media.popularity);
		} else if (entries.size < limit) {
			entries.set(id, {
				label: label.trim(),
				popularity: media.popularity,
				url: `https://anilist.co/${mode}/${id}/`,
			});
		}
	}

	if (entries.size === 0)
		throw new Error(
			`No completed ${mode} found for this AniList user with these settings`,
		);
	return rankByPopularity([...entries.values()]);
};
