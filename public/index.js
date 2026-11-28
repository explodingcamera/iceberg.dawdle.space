import { getData } from "./api.js?v=3";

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
	for (const control of form.elements) control.disabled = loading;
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
		text.textContent = cleanDisplayName(label);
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
	const options = Object.fromEntries(new FormData(form));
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
		period: options.period,
		result_count: data.length,
	});
};

window.addEventListener("load", () => {
	const form = document.getElementById("form");
	const mode = form.elements.namedItem("mode");
	const amount = form.elements.namedItem("amount");
	const updateChartSize = () => {
		const max = mode.value === "artists" ? 100 : 50;
		amount.max = max;
		if (amount.valueAsNumber > max) amount.valueAsNumber = max;
	};
	mode.addEventListener("change", updateChartSize);
	updateChartSize();
	const provider = form.elements.namedItem("provider");
	const username = form.elements.namedItem("user");
	form.addEventListener("submit", handleSubmit);

	const advanced = form.querySelector(".advanced-settings");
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
		reset.hidden = !defaults.some(([control, value]) =>
			control.type === "checkbox"
				? control.checked !== value
				: control.value !== value,
		);
	};
	advanced.addEventListener("input", updateReset);
	reset.addEventListener("click", () => {
		for (const [control, value] of defaults) {
			if (control.type === "checkbox") {
				control.checked = value;
			} else {
				control.value = value;
			}
		}
		advanced.querySelector("summary").focus();
		updateReset();
	});
	updateReset();

	try {
		const savedProvider = localStorage.getItem("iceberg:provider");
		if (
			[...provider.options].some((option) => option.value === savedProvider)
		) {
			provider.value = savedProvider;
		}
		username.value = localStorage.getItem("iceberg:username") ?? username.value;
	} catch {
		// The form still works if storage is unavailable.
	}

	provider.addEventListener("change", () => {
		try {
			localStorage.setItem("iceberg:provider", provider.value);
		} catch {}
	});
	username.addEventListener("change", () => {
		try {
			localStorage.setItem("iceberg:username", username.value);
		} catch {}
	});

	const button = document.getElementById("download");
	button.addEventListener("click", downloadJPG);

	document.getElementById("back").addEventListener("click", handleBack);
});
