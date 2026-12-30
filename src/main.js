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

/** Shows one tab and hides the others. */
function showTab(name) {
  for (const tab of TABS) {
    document.getElementById(`tab-${tab}`).setAttribute("aria-selected", String(tab === name));
    document.getElementById(`panel-${tab}`).hidden = tab !== name;
  }
  history.replaceState(null, "", `#${name}`);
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
    app.events.dispatchEvent(new Event("stego"));
  },
  /** Shows Eve's latest verdict in the channel drawing. */
  setEveStatus(text) {
    document.getElementById("channel-eve").textContent = text;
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

selfTest().then((ok) => {
  document.getElementById("warning").hidden = ok;
  document.documentElement.dataset.selfTest = ok ? "passed" : "failed";
});
