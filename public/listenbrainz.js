const baseUrl = "https://api.listenbrainz.org/1/";
const modes = {
	artists: ["artists", "artist", "artist_name", "artist"],
	albums: [
		"release-groups",
		"release_group",
		"release_group_name",
		"release-group",
	],
	tracks: ["recordings", "recording", "track_name", "recording"],
};
const ranges = {
	"7day": "week",
	"1month": "month",
	"3month": "quarter",
	"6month": "half_yearly",
	"12month": "year",
	overall: "all_time",
};
const mbidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const statsCache = new Map();
const playsCache = new Map();
const cacheTtl = 5 * 60_000;
let nextRequest = 0;
let retryAt = 0;

const remember = (cache, key, value, capacity) => {
	cache.delete(key);
	cache.set(key, { value, expires: performance.now() + cacheTtl });
	if (cache.size > capacity) cache.delete(cache.keys().next().value);
};

const request = async (path, options) => {
	for (;;) {
		const now = performance.now();
		if (retryAt > now) {
			const seconds = Math.ceil((retryAt - now) / 1000);
			throw new Error(
				`ListenBrainz is rate limiting requests. Try again in ${seconds} seconds`,
			);
		}
		const wait = nextRequest - now;
		if (wait <= 0) {
			nextRequest = now + 1000;
			break;
		}
		await new Promise((resolve) => setTimeout(resolve, Math.ceil(wait)));
	}
	const response = await fetch(`${baseUrl}${path}`, {
		...options,
		signal: AbortSignal.timeout(8000),
	});
	if (
		response.status === 429 ||
		response.headers.get("X-RateLimit-Remaining") === "0"
	) {
		const retryAfter = Number(
			response.headers.get("X-RateLimit-Reset-In") ??
				response.headers.get("Retry-After"),
		);
		const seconds =
			Number.isFinite(retryAfter) && retryAfter > 0
				? Math.ceil(retryAfter)
				: 10;
		retryAt = Math.max(retryAt, performance.now() + seconds * 1000);
		if (response.status === 429) {
			throw new Error(
				`ListenBrainz is rate limiting requests. Try again in ${seconds} seconds`,
			);
		}
	}
	return response;
};

export const getListenBrainzChart = async ({
	user,
	mode,
	period,
	amount,
	filter,
	exclude = "",
}) => {
	user = user.trim();
	if (!user || user === "." || user === ".." || user.includes("/")) {
		throw new Error("Enter a valid ListenBrainz username");
	}
	const [collection, entity, nameField, linkType] = modes[mode];
	const limit = Number(amount);
	const count = limit + 20;
	const params = new URLSearchParams({ range: ranges[period] });
	const path = `stats/user/${encodeURIComponent(user)}/${collection}?${params}`;
	const cachedStats = statsCache.get(path);
	let items;
	if (
		cachedStats?.expires > performance.now() &&
		cachedStats.value.count >= count
	) {
		items = cachedStats.value.items;
	} else {
		const stats = await request(`${path}&count=${count}`);
		if (stats.status === 204) {
			if (period !== "overall") {
				throw new Error(
					"ListenBrainz has no stats for this period yet. Try Overall",
				);
			}
			const error = new Error(
				"ListenBrainz has no overall stats for this chart type yet",
			);
			error.statsUrl = `https://listenbrainz.org/user/${encodeURIComponent(user)}/stats/`;
			throw error;
		}
		if (stats.status === 404) throw new Error("ListenBrainz user not found");
		if (!stats.ok) throw new Error("ListenBrainz is temporarily unavailable");
		const data = await stats.json();
		items = data?.payload?.[collection.replace("-", "_")];
		if (!Array.isArray(items))
			throw new Error("ListenBrainz returned invalid statistics");
		remember(statsCache, path, { items, count }, 16);
	}
	if (items.length === 0) {
		throw new Error(
			period === "overall"
				? "ListenBrainz found no overall results for this chart type. Try a different chart type"
				: "ListenBrainz found no results for this chart type and period. Try Overall",
		);
	}

	const mbidKey = `${entity}_mbid`;
	const exclusions = exclude.split("\n").flatMap((line) => {
		const rule = line.trim();
		const exact =
			rule.length >= 2 && rule.startsWith('"') && rule.endsWith('"');
		const text = (exact ? rule.slice(1, -1).trim() : rule).toLowerCase();
		return text ? [{ text, exact }] : [];
	});
	const isExcluded = (name) => {
		if (exclusions.length === 0) return false;
		const normalized = name.trim().toLowerCase();
		return exclusions.some(({ text, exact }) =>
			exact ? normalized === text : normalized.includes(text),
		);
	};
	const candidates = items.slice(0, count).flatMap((item) => {
		const id = item?.[mbidKey];
		const name = item?.[nameField];
		if (
			typeof id !== "string" ||
			!mbidPattern.test(id) ||
			typeof name !== "string"
		) {
			return [];
		}
		if (isExcluded(name)) return [];
		if (mode === "artists") {
			return !filter && name.includes(", ") ? [] : [{ id, label: name }];
		}
		if (typeof item.artist_name !== "string" || isExcluded(item.artist_name))
			return [];
		return [{ id, label: `${item.artist_name} – ${name}` }];
	});
	if (candidates.length === 0) {
		throw new Error(
			"None of the top items qualify for this chart. Try a larger chart size or a different chart type",
		);
	}

	const plays = new Map();
	const missing = new Set();
	for (const { id } of candidates) {
		const cached = playsCache.get(`${entity}:${id}`);
		if (cached?.expires > performance.now()) {
			if (cached.value !== null) plays.set(id, cached.value);
		} else {
			missing.add(id);
		}
	}
	if (missing.size > 0) {
		const popularity = await request(`popularity/${linkType}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ [`${mbidKey}s`]: [...missing] }),
		});
		if (!popularity.ok)
			throw new Error("ListenBrainz is temporarily unavailable");
		const counts = await popularity.json();
		if (!Array.isArray(counts))
			throw new Error("ListenBrainz returned invalid popularity data");
		for (const item of counts) {
			const id = item?.[mbidKey];
			const count = item?.total_listen_count;
			if (!missing.has(id)) continue;
			if (Number.isSafeInteger(count) && count >= 0) plays.set(id, count);
			if (plays.has(id) || count === null) {
				remember(playsCache, `${entity}:${id}`, plays.get(id) ?? null, 2048);
			}
		}
	}
	const entries = candidates
		.filter(({ id }) => plays.has(id))
		.slice(0, limit)
		.sort((a, b) => plays.get(a.id) - plays.get(b.id))
		.reverse();
	if (entries.length === 0) {
		throw new Error(
			"ListenBrainz has no global play counts for these items. Try a different chart type or period",
		);
	}

	const min = plays.get(entries.at(-1).id);
	const range = plays.get(entries[0].id) - min;
	return entries.map(({ id, label }, index) => {
		const rank = entries.length === 1 ? 0 : index / (entries.length - 1);
		const obscurity = range === 0 ? rank : 1 - (plays.get(id) - min) / range;
		return {
			label,
			tier: Math.round(rank * 6 * 0.75 + obscurity * 6 * 0.25),
			url: `https://musicbrainz.org/${linkType}/${id}`,
		};
	});
};
