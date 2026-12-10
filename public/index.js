import { getData } from "./api.js?v=15";

if (document.location.host === "explodingcamera.github.io") {
	document.location = "https://iceberg.dawdle.space/";
}

const track = (name, properties) => {
	const tracker = document.getElementById("liwan-tracker");
	if (!tracker?.dataset.entity) return;
	import(tracker.src)
		.then(({ event }) =>
			event(name, { entity: tracker.dataset.entity, properties }),
		)
		.catch(() => {});
};

const downloadJPG = () => {
	track("iceberg_download_clicked");
	const link = document.createElement("a");
	link.href = document.getElementById("chart-preview").src;
	link.download = "iceberg.jpg";
	link.click();
};

const showScreen = (id) => {
	for (const screen of document.getElementsByClassName("screen"))
		screen.classList.toggle("active", screen.id === id);

	const heading = document.querySelector(`#${id} [tabindex="-1"]`);
	heading?.focus();
};

const setError = (error) => {
	const errorMessage = document.getElementById("error");
	errorMessage.textContent = `Error: ${error.message}.`;
	if (error.statsUrl) {
		const link = document.createElement("a");
		link.href = error.statsUrl;
		link.textContent = "Open your ListenBrainz Stats tab";
		link.target = "_blank";
		link.rel = "noopener";
		errorMessage.append(" ", link, ".");
	}
};

const setLoading = (form, loading) => {
	for (const control of form.elements)
		control.disabled = loading || Boolean(control.closest("label[hidden]"));
	const button = form.elements.namedItem("submit");
	button.firstElementChild.hidden = loading;
	button.lastElementChild.hidden = !loading;
	form.setAttribute("aria-busy", String(loading));
};

const handleBack = () => {
	showScreen("form-screen");
};

const cleanDisplayName = (name) =>
	name
		.replace(/\s*[.:\-–—]?\s*\(Original[^)]*\)/gi, "")
		.replace(/\s{2,}/g, " ")
		.trim();

const animateAdvancedSettings = (details) => {
	let animation;
	let targetOpen;
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

	details.querySelector("summary").addEventListener("click", (event) => {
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

const renderChart = async (data, options) => {
	const { snapdom } = await import("https://esm.sh/@zumer/snapdom@3.8.3").catch(
		() => {
			throw new Error("Couldn’t load the chart renderer. Please try again");
		},
	);
	const template = document.getElementById("chart-template");
	const chart = template.content.firstElementChild.cloneNode(true);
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
		for (const row of chart.children) {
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

const handleSubmit = async (e) => {
	e.preventDefault();
	const form = e.currentTarget;
	if (form.elements.namedItem("submit").disabled) return;
	const { media_mode, steam_profile, ...options } = Object.fromEntries(
		new FormData(form),
	);
	if (media_mode) options.mode = media_mode;
	if (options.provider === "steam") {
		options.user = steam_profile;
		options.mode = "games";
	}
	document.getElementById("error").textContent = "";
	setLoading(form, true);

	let data;
	try {
		data = await getData(options);
		const image = await renderChart(data, options);
		const preview = document.getElementById("chart-preview");
		const previousUrl = preview.src;
		preview.src = URL.createObjectURL(image);
		if (previousUrl.startsWith("blob:")) URL.revokeObjectURL(previousUrl);
		document
			.getElementById("result-screen")
			.classList.toggle("show-tier-labels", Boolean(options.show_tier_labels));
	} catch (error) {
		setError(error);
		return;
	} finally {
		setLoading(form, false);
	}

	showScreen("result-screen");

	track("iceberg_generated", {
		provider: options.provider,
		chart_type: options.mode,
		...(options.period && { period: options.period }),
		...(options.selection && { selection: options.selection }),
		result_count: data.length,
	});
};

window.addEventListener("load", () => {
	const form = document.getElementById("form");
	const provider = form.elements.namedItem("provider");
	const mode = form.elements.namedItem("mode");
	const mediaMode = form.elements.namedItem("media_mode");
	const amount = form.elements.namedItem("amount");
	const providerOptions = form.querySelectorAll("[data-chart-options]");
	const username = form.elements.namedItem("user");
	const steamProfile = form.elements.namedItem("steam_profile");
	form.addEventListener("submit", handleSubmit);

	const advanced = form.querySelector(".advanced-settings");
	animateAdvancedSettings(advanced);
	const reset = form.querySelector(".reset-customization");
	const defaults = [
		...advanced.querySelectorAll("input, select, textarea"),
	].map((control) => {
		if (control.type === "checkbox") return [control, control.defaultChecked];
		if (control instanceof HTMLSelectElement) {
			const option =
				control.querySelector("option[selected]") ?? control.options[0];
			return [control, option?.value ?? ""];
		}
		return [control, control.defaultValue];
	});
	const updateReset = () => {
		reset.hidden = !defaults.some(
			([control, value]) =>
				!control.closest("label[hidden]") &&
				(control.type === "checkbox" ? control.checked : control.value) !==
					value,
		);
	};
	const updateProviderOptions = () => {
		let visibleOptions;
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
			label.hidden = !visibleOptions.includes(label.dataset.chartOptions);
			label.control.disabled = label.hidden;
		}
		const max = visibleOptions.includes("artists") ? 100 : 50;
		amount.max = max;
		if (amount.valueAsNumber > max) amount.valueAsNumber = max;
		updateReset();
	};
	advanced.addEventListener("input", updateReset);
	reset.addEventListener("click", () => {
		for (const [control, value] of defaults) {
			if (control.closest("label[hidden]")) continue;
			if (control.type === "checkbox") {
				control.checked = value;
			} else {
				control.value = value;
			}
		}
		advanced.querySelector("summary").focus();
		updateReset();
	});

	try {
		const savedProvider = localStorage.getItem("iceberg:provider");
		if (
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

	const button = document.getElementById("download");
	button.addEventListener("click", downloadJPG);

	document.getElementById("back").addEventListener("click", handleBack);
});
