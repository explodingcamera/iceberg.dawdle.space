import {
	type EventProperties,
	event,
	trackPageviews,
} from "@liwan.dev/tracker";
import { getData } from "./api";
import type { ChartEntry, ChartOptions } from "./types";

if (document.location.host === "explodingcamera.github.io") {
	document.location = "https://iceberg.dawdle.space/";
}

const analytics = {
	endpoint: "https://a.explodingcamera.com/api/event",
	entity: "lastfm",
};
trackPageviews(analytics);

const track = (name: string, properties?: EventProperties) => {
	void event(name, { ...analytics, properties }).catch(() => {});
};

const downloadJPG = () => {
	track("iceberg_download_clicked");
	const link = document.createElement("a");
	link.href = document.querySelector<HTMLImageElement>("#chart-preview")!.src;
	link.download = "iceberg.jpg";
	link.click();
};

const showScreen = (id: string) => {
	for (const screen of document.getElementsByClassName("screen"))
		screen.classList.toggle("active", screen.id === id);

	const heading = document.querySelector<HTMLElement>(`#${id} [tabindex="-1"]`);
	heading?.focus();
};

const setError = (error: unknown) => {
	const errorMessage = document.getElementById("error")!;
	const message = error instanceof Error ? error.message : String(error);
	errorMessage.textContent = `Error: ${message}.`;
	if (
		error instanceof Error &&
		"statsUrl" in error &&
		typeof error.statsUrl === "string"
	) {
		const link = document.createElement("a");
		link.href = error.statsUrl;
		link.textContent = "Open your ListenBrainz Stats tab";
		link.target = "_blank";
		link.rel = "noopener";
		errorMessage.append(" ", link, ".");
	}
};

const setLoading = (form: HTMLFormElement, loading: boolean) => {
	for (const control of form.elements) {
		if ("disabled" in control)
			control.disabled = loading || Boolean(control.closest("label[hidden]"));
	}
	const button = form.querySelector<HTMLButtonElement>("#submit")!;
	button.querySelector("span")!.hidden = loading;
	button.querySelector<HTMLElement>(".spinner")!.hidden = !loading;
	form.setAttribute("aria-busy", String(loading));
};

const handleBack = () => {
	showScreen("form-screen");
};

const cleanDisplayName = (name: string) =>
	name
		.replace(/\s*[.:\-–—]?\s*\(Original[^)]*\)/gi, "")
		.replace(/\s{2,}/g, " ")
		.trim();

const animateAdvancedSettings = (details: HTMLDetailsElement) => {
	let animation: Animation | null = null;
	let targetOpen = false;
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

	details.querySelector("summary")!.addEventListener("click", (event) => {
		if (!details.animate) return;
		event.preventDefault();

		const open = !(animation ? targetOpen : details.open);
		const start = details.getBoundingClientRect().height;
		animation?.cancel();
		animation = null;
		details.open = open;
		if (reducedMotion.matches) return;

		const end = details.getBoundingClientRect().height;
		if (start === end) return;
		targetOpen = open;
		details.open = true;
		const transition = details.animate(
			[
				{ height: `${start}px`, overflow: "hidden" },
				{ height: `${end}px`, overflow: "hidden" },
			],
			{ duration: 260, easing: "ease" },
		);
		animation = transition;
		transition.onfinish = () => {
			if (animation !== transition) return;
			details.open = open;
			animation = null;
		};
	});
};

const renderChart = async (data: ChartEntry[], options: ChartOptions) => {
	const { snapdom } = await import("@zumer/snapdom").catch(() => {
		throw new Error("Couldn’t load the chart renderer. Please try again");
	});
	const template =
		document.querySelector<HTMLTemplateElement>("#chart-template")!;
	const chart = template.content
		.querySelector("ul")!
		.cloneNode(true) as HTMLUListElement;
	for (const { label, tier } of data) {
		const row = chart.children[tier];
		if (!row) throw new Error("The chart service returned an invalid tier");
		const text = document.createElement("span");
		text.textContent =
			options.provider === "lastfm" || options.provider === "listenbrainz"
				? cleanDisplayName(label)
				: label;
		row.appendChild(text);
	}

	if (/^#[\da-f]{6}$/i.test(options.border_color)) {
		chart.style.setProperty("--chart-color", options.border_color);
	}
	const width = ["1", "3", "5"].includes(options.border_width)
		? options.border_width
		: "3";
	chart.style.setProperty("--chart-border-width", `${width}px`);
	chart.classList.toggle("no-outer-border", Boolean(options.hide_outer_border));
	chart.classList.toggle(
		"no-tier-dividers",
		Boolean(options.hide_tier_dividers),
	);
	chart.classList.toggle("show-tier-labels", Boolean(options.show_tier_labels));

	document.body.append(chart);
	try {
		await document.fonts.ready;
		for (const row of chart.querySelectorAll("li")) {
			for (
				let size = 21;
				size >= 11 && row.scrollHeight > row.clientHeight;
				size -= 2
			) {
				row.style.setProperty("--entry-size", `${size}px`);
			}
		}
		const result = await snapdom(chart);
		return await result.toBlob({ format: "jpg", quality: 0.98, dpr: 1 });
	} finally {
		chart.remove();
	}
};

const handleSubmit = async (e: SubmitEvent) => {
	e.preventDefault();
	const form = e.currentTarget as HTMLFormElement;
	if (form.querySelector<HTMLButtonElement>("#submit")!.disabled) return;
	const fields = new FormData(form);
	const text = (name: string) => fields.get(name)?.toString() ?? "";
	const options: ChartOptions = {
		provider: text("provider"),
		user: text("user"),
		mode: text("media_mode") || text("mode"),
		period: text("period"),
		amount: text("amount"),
		selection: text("selection"),
		exclude: text("exclude"),
		filter: fields.has("filter"),
		title_language: text("title_language"),
		separate_seasons: fields.has("separate_seasons"),
		include_movies: fields.has("include_movies"),
		include_specials: fields.has("include_specials"),
		include_ovas: fields.has("include_ovas"),
		border_color: text("border_color"),
		border_width: text("border_width"),
		hide_outer_border: fields.has("hide_outer_border"),
		hide_tier_dividers: fields.has("hide_tier_dividers"),
		show_tier_labels: fields.has("show_tier_labels"),
	};
	if (options.provider === "steam") {
		options.user = text("steam_profile");
		options.mode = "games";
	}
	document.getElementById("error")!.textContent = "";
	setLoading(form, true);

	let data: ChartEntry[];
	try {
		data = await getData(options);
		const image = await renderChart(data, options);
		const preview = document.querySelector<HTMLImageElement>("#chart-preview")!;
		const previousUrl = preview.src;
		preview.src = URL.createObjectURL(image);
		if (previousUrl.startsWith("blob:")) URL.revokeObjectURL(previousUrl);
		document
			.getElementById("result-screen")!
			.classList.toggle("show-tier-labels", Boolean(options.show_tier_labels));
	} catch (error) {
		setError(error);
		return;
	} finally {
		setLoading(form, false);
	}

	showScreen("result-screen");

	track("iceberg_generated", {
		provider: options.provider ?? "lastfm",
		chart_type: options.mode,
		...(options.period && { period: options.period }),
		...(options.selection && { selection: options.selection }),
		result_count: data.length,
	});
};

document.addEventListener("DOMContentLoaded", () => {
	const form = document.querySelector<HTMLFormElement>("#form")!;
	const provider =
		document.querySelector<HTMLSelectElement>(".title-provider")!;
	const mode = form.querySelector<HTMLSelectElement>('[name="mode"]')!;
	const mediaMode = form.querySelector<HTMLSelectElement>(
		'[name="media_mode"]',
	)!;
	const amount = form.querySelector<HTMLInputElement>('[name="amount"]')!;
	const providerDescriptions = document.querySelectorAll<HTMLSpanElement>(
		"[data-provider-description]",
	);
	const providerOptions = form.querySelectorAll<HTMLLabelElement>(
		"[data-chart-options]",
	);
	const username = form.querySelector<HTMLInputElement>('[name="user"]')!;
	const steamProfile = form.querySelector<HTMLInputElement>(
		'[name="steam_profile"]',
	)!;
	form.addEventListener("submit", handleSubmit);

	const advanced =
		form.querySelector<HTMLDetailsElement>(".advanced-settings")!;
	animateAdvancedSettings(advanced);
	const reset = form.querySelector<HTMLButtonElement>(".reset-customization")!;
	const defaults = [
		...advanced.querySelectorAll<
			HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
		>("input, select, textarea"),
	].map((control) => {
		if (control instanceof HTMLInputElement && control.type === "checkbox") {
			return { control, checked: control.defaultChecked };
		}
		if (control instanceof HTMLSelectElement) {
			const option =
				control.querySelector<HTMLOptionElement>("option[selected]") ??
				control.options[0];
			return { control, value: option?.value ?? "" };
		}
		return { control, value: control.defaultValue };
	});
	const updateReset = () => {
		reset.hidden = !defaults.some(
			(setting) =>
				!setting.control.closest("label[hidden]") &&
				(setting.checked !== undefined
					? setting.control.checked !== setting.checked
					: setting.control.value !== setting.value),
		);
	};
	const updateProviderOptions = () => {
		for (const description of providerDescriptions) {
			description.hidden =
				description.dataset.providerDescription !== provider.value;
		}
		let visibleOptions: string[];
		switch (provider.value) {
			case "steam":
				visibleOptions = ["steam"];
				break;
			case "anilist":
				visibleOptions = ["username", "anilist", mediaMode.value];
				break;
			default:
				visibleOptions = ["username", "music", mode.value];
		}
		for (const label of providerOptions) {
			label.hidden = !visibleOptions.includes(label.dataset.chartOptions ?? "");
			if (label.control && "disabled" in label.control)
				label.control.disabled = label.hidden;
		}
		const max = visibleOptions.includes("artists") ? 100 : 50;
		amount.max = String(max);
		if (amount.valueAsNumber > max) amount.valueAsNumber = max;
		updateReset();
	};
	advanced.addEventListener("input", updateReset);
	reset.addEventListener("click", () => {
		for (const setting of defaults) {
			const { control } = setting;
			if (control.closest("label[hidden]")) continue;
			if (setting.checked !== undefined) {
				setting.control.checked = setting.checked;
			} else {
				control.value = setting.value;
			}
		}
		advanced.querySelector("summary")!.focus();
		updateReset();
	});

	try {
		const savedProvider = localStorage.getItem("iceberg:provider");
		if (
			savedProvider !== null &&
			[...provider.options].some((option) => option.value === savedProvider)
		) {
			provider.value = savedProvider;
		}
		username.value = localStorage.getItem("iceberg:username") ?? username.value;
		steamProfile.value = localStorage.getItem("iceberg:steam-profile") ?? "";
	} catch {
		// The form still works if storage is unavailable.
	}
	updateProviderOptions();

	mode.addEventListener("change", updateProviderOptions);
	mediaMode.addEventListener("change", updateProviderOptions);
	provider.addEventListener("change", () => {
		updateProviderOptions();
		try {
			localStorage.setItem("iceberg:provider", provider.value);
		} catch {}
	});
	username.addEventListener("change", () => {
		try {
			localStorage.setItem("iceberg:username", username.value);
		} catch {}
	});
	steamProfile.addEventListener("change", () => {
		try {
			localStorage.setItem("iceberg:steam-profile", steamProfile.value);
		} catch {}
	});

	const button = document.getElementById("download")!;
	button.addEventListener("click", downloadJPG);

	document.getElementById("back")!.addEventListener("click", handleBack);
});
