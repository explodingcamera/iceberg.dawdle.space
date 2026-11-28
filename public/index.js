import { snapdom } from "https://esm.sh/@zumer/snapdom@3.8.3";
import { getData } from "./api.js?v=3";

if (document.location.host === "explodingcamera.github.io") {
	document.location = "https://iceberg.dawdle.space/";
}

const downloadJPG = () => {
	const el = document.getElementById("results");

	snapdom(el, { scale: 2 }).then((result) =>
		result.download({ format: "jpg", filename: "iceberg" }),
	);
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

const handleSubmit = async (e) => {
	e.preventDefault();
	const form = e.currentTarget;
	if (form.elements.namedItem("submit").disabled) return;
	const options = Object.fromEntries(new FormData(form));
	document.getElementById("error").textContent = "";
	setLoading(form, true);

	const results = document.getElementsByClassName("result");
	let data;
	try {
		data = await getData(options);
		if (data.some((entry) => !results[entry.tier])) {
			throw new Error("The chart service returned an invalid tier");
		}
	} catch (error) {
		setError(error);
		return;
	} finally {
		setLoading(form, false);
	}

	for (const result of results) result.replaceChildren();
	for (const { label, tier, url } of data) {
		const result = results[tier];
		const text = document.createElement("a");
		text.textContent = cleanDisplayName(label);
		text.href = url;
		text.target = "_blank";
		text.rel = "noopener";
		result.appendChild(text);
	}

	showScreen("result-screen");
};

window.addEventListener("load", () => {
	document.getElementById("form").addEventListener("submit", handleSubmit);

	const button = document.getElementById("download");
	button.addEventListener("click", downloadJPG);

	document.getElementById("back").addEventListener("click", handleBack);
});
