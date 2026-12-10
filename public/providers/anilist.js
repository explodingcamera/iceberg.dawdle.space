import { createExclusionFilter, rankByPopularity } from "../chart.js";
import { dateKey, findAnimeSeries } from "./anilist-series.js?v=2";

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

const request = async (query, variables) => {
	const response = await fetch("https://graphql.anilist.co", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ query, variables }),
		signal: AbortSignal.timeout(8000),
	}).catch(() => {
		throw new Error("Couldn’t reach AniList. Please try again");
	});
	const result = await response.json().catch(() => null);
	const errors = Array.isArray(result?.errors) ? result.errors : [];
	const hasStatus = (status) =>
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
}) => {
	user = user.trim();
	if (!user) throw new Error("Enter an AniList username");

	const type = mode.toUpperCase();
	const limit = Number(amount);
	const isExcluded = createExclusionFilter(exclude);
	const groupSeasons = type === "ANIME" && !separate_seasons;
	const hiddenFormats = new Set();
	if (type === "ANIME") {
		if (!include_movies) hiddenFormats.add("MOVIE");
		if (!include_specials) hiddenFormats.add("SPECIAL");
		if (!include_ovas) hiddenFormats.add("OVA");
	}
	const completed = new Map();
	const preferredLanguage =
		title_language === "english" || title_language === "native"
			? title_language
			: "romaji";
	const localizedTitle = (title) =>
		title[preferredLanguage] || title.romaji || title.userPreferred;

	for (let chunk = 1; ; chunk += 1) {
		const data = await request(query, {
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
				const { id, title, popularity } = entry?.media ?? {};
				if (
					entry?.status !== "COMPLETED" ||
					!Number.isInteger(id) ||
					!Number.isInteger(popularity) ||
					!localizedTitle(title ?? {})?.trim()
				)
					continue;
				completed.set(id, entry);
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
				const data = await request(catalogQuery, { ids });
				if (!Array.isArray(data?.Page?.media))
					throw new Error("AniList returned invalid season relationships");
				return data.Page.media;
			})
		: new Map();
	const entries = new Map();
	for (const { media } of selected) {
		if (hiddenFormats.has(media.format)) continue;
		const title = localizedTitle(media.title);
		const series = seriesById.get(media.id);
		const id = series?.id ?? media.id;
		const label = localizedTitle(series?.title ?? {}) || title;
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
