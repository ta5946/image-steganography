/**
 * Entry point: tab switching, the channel drawing, the startup self test and
 * the shared state that passes Alice's stego image to Bob and Eve.
 */

import { selfTest } from "./image_io.js";
import { initHide } from "./tabs/hide.js";
import { initExtract } from "./tabs/extract.js";
import { initAnalyze } from "./tabs/analyze.js";

/** Bundled demo images, see assets/images/README.md. */
export const SAMPLES = [
  { file: "hats.png", label: "Hats" },
  { file: "cameraman.png", label: "Cameraman" },
  { file: "hubble_deep_field.jpg", label: "Hubble Deep Field (JPEG)" },
  { file: "retina.jpg", label: "Retina (JPEG)" },
  { file: "rocket.jpg", label: "Rocket launch (JPEG)" },
  { file: "rocket_round.png", label: "Round rocket (transparent corners)" },
];

const TABS = ["hide", "extract", "analyze"];

/** Moves the file chip from Alice past Eve to Bob, drawing a solid trail behind it. */
function sendFile() {
  const chip = document.getElementById("channel-file");
  const trail = document.getElementById("channel-trail");
  const stops = ["12%", "50%", "50%", "76%"];
  const offsets = [0, 0.45, 0.6, 1];
  const timing = { duration: 1600, easing: "ease-in-out", fill: "forwards" };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) timing.duration = 0;
  chip.animate(stops.map((left, i) => ({ left, offset: offsets[i] })), timing);
  trail.animate(stops.map((width, i) => ({ width, offset: offsets[i] })), timing);
}

/** Shows one tab and hides the others. */
function showTab(name) {
  for (const tab of TABS) {
    document.getElementById(`tab-${tab}`).setAttribute("aria-selected", String(tab === name));
    document.getElementById(`panel-${tab}`).hidden = tab !== name;
  }
  markNode(name);
  history.replaceState(null, "", `#${name}`);
}

/** Outlines the person in the channel drawing whose tab is open. */
function markNode(name) {
  for (const node of document.querySelectorAll("[data-go]")) {
    node.setAttribute("aria-current", String(node.dataset.go === name));
  }
}

const app = {
  /** The latest stego image from the Hide tab: pixels, size, PNG blob and the cover pixels. */
  stego: null,
  events: new EventTarget(),
  showTab,
  /** Publishes a new stego image to the other tabs and the channel drawing. */
  publishStego(stego) {
    app.stego = stego;
    document.getElementById("channel-file").textContent = `stego.png · ${stego.sizeText}`;
    sendFile();
    app.events.dispatchEvent(new Event("stego"));
  },
  /** Shows Eve's latest verdict in the channel drawing, with a solid tap when she found data. */
  setEveStatus(text, { found = false } = {}) {
    document.getElementById("channel-eve").textContent = text;
    document.querySelector(".channel").dataset.eve = found ? "found" : "";
  },
};

for (const button of document.querySelectorAll("[data-tab]")) {
  button.addEventListener("click", () => showTab(button.dataset.tab));
}
for (const button of document.querySelectorAll("[data-go]")) {
  button.addEventListener("click", () => showTab(button.dataset.go));
}

initHide(app, SAMPLES);
initExtract(app);
initAnalyze(app);

const start = location.hash.slice(1);
if (TABS.includes(start)) showTab(start);
else markNode("hide");

selfTest().then((ok) => {
  document.getElementById("warning").hidden = ok;
  document.documentElement.dataset.selfTest = ok ? "passed" : "failed";
});
