/**
 * Analyze tab: Eve looks at the LSB plane, runs the chi-square attack and
 * tries to read a message without any password.
 */

import { loadImage, drawPixels, formatBytes } from "../image_io.js";
import { lsbPlane, chiSquareCurve, chiSquareWindows, verdict, rsAnalysis, RS_SUSPICIOUS } from "../analysis.js";
import { extract, capacityBytes, TYPE_RANDOM, TYPE_IMAGE } from "../stego.js";
import { formatNumber } from "./common.js";

const SVG = "http://www.w3.org/2000/svg";

/** Makes an SVG element with attributes. */
function svg(tag, attributes = {}, text = "") {
  const element = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text) element.textContent = text;
  return element;
}

/**
 * Draws the chi-square curve of the image, and of the cover before hiding if known,
 * with a dashed line where the verdict sees the end of the hidden data and a legend above.
 * Without a curve, it draws only the empty axes and the full legend.
 */
function drawPlot(container, curve, coverCurve, endPortion) {
  const width = 600;
  const height = 320;
  const left = 36;
  const right = 12;
  const top = 40;
  const bottom = 30;
  const x = (portion) => left + portion * (width - left - right);
  const y = (probability) => top + (1 - probability) * (height - top - bottom);
  const plot = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "Chi-square probability over growing portions of the image" });

  for (const level of [0, 0.5, 1]) {
    plot.append(svg("line", { x1: left, x2: width - right, y1: y(level), y2: y(level), stroke: "#b9af9f", "stroke-width": 1 }));
    plot.append(svg("text", { x: 0, y: y(level) + 4 }, level.toFixed(1)));
  }
  for (const portion of [0, 0.5, 1]) {
    plot.append(svg("text", { x: x(portion) - (portion === 1 ? 32 : portion ? 14 : 0), y: height - 8 }, `${portion * 100}%`));
  }
  const line = (points, attributes) => svg("polyline", {
    points: [{ portion: 0, probability: points[0].probability }, ...points]
      .map((point) => `${x(point.portion).toFixed(1)},${y(point.probability).toFixed(1)}`).join(" "),
    fill: "none", "stroke-linejoin": "round", ...attributes,
  });
  if (coverCurve) plot.append(line(coverCurve, { stroke: "#7c7f6a", "stroke-width": 2, "stroke-dasharray": "5 4" }));
  if (endPortion) {
    plot.append(svg("line", { x1: x(endPortion), x2: x(endPortion), y1: top, y2: height - bottom, stroke: "#8e3b2a", "stroke-dasharray": "3 3" }));
  }
  if (curve) plot.append(line(curve, { stroke: "#26231f", "stroke-width": 2.5 }));

  const legend = [{ label: "Stego", stroke: "#26231f", width: 2.5 }];
  if (coverCurve || !curve) legend.push({ label: "Clean", stroke: "#7c7f6a", width: 2, dash: "5 4" });
  let end = width - right;
  for (const item of legend.reverse()) {
    const textStart = end - item.label.length * 8.4;
    plot.append(svg("text", { x: textStart, y: 16 }, item.label));
    plot.append(svg("line", {
      x1: textStart - 34, x2: textStart - 8, y1: 11, y2: 11,
      stroke: item.stroke, "stroke-width": item.width, ...(item.dash ? { "stroke-dasharray": item.dash } : {}),
    }));
    end = textStart - 54;
  }
  container.replaceChildren(plot);
}

/** Shows the last bit of one channel as black and white, or of all three in color. */
function channelPlane(plane, channel) {
  if (channel === "all") return plane;
  const out = new Uint8ClampedArray(plane.length);
  for (let i = 0; i < plane.length; i += 4) {
    out[i] = out[i + 1] = out[i + 2] = plane[i + Number(channel)];
    out[i + 3] = 255;
  }
  return out;
}

/** Sets up the Analyze tab. */
export function initAnalyze(app) {
  const $ = (id) => document.getElementById(id);
  let image = null;
  let channel = "all";
  let bit = 0;

  /** Draws the chosen bit plane for the chosen channel. */
  function drawPlane() {
    if (!image) return;
    drawPixels($("analyze-lsb"), channelPlane(lsbPlane(image.pixels, bit), channel), image.width, image.height);
  }

  /** Runs every attack on an image and shows the results. */
  async function analyze(loaded, name, coverPixels = null) {
    image = loaded;
    const { pixels, width, height } = image;
    drawPixels($("analyze-image"), pixels, width, height);
    $("analyze-image-info").textContent = `${name}, ${formatNumber(width)} × ${formatNumber(height)} px`;
    $("analyze-headline").textContent = "Analyzing…";

    drawPlane();

    const curve = chiSquareCurve(pixels);
    const result = verdict(curve, chiSquareWindows(pixels));
    const coverCurve = coverPixels ? chiSquareCurve(coverPixels) : null;
    drawPlot($("analyze-plot"), curve, coverCurve, result.suspicious ? result.endPortion : 0);

    const rs = rsAnalysis(pixels, width, height).rate;
    const rsPercent = Math.round(rs * 100);
    $("analyze-rs").textContent = `${rsPercent}% of values`;
    const percent = Math.round(result.endPortion * 100);
    if (result.suspicious) {
      $("analyze-headline").textContent = "Hidden data found";
      $("analyze-explanation").textContent = percent >= 100
        ? "The probability stays high across the whole image, so hidden data fills all of it."
        : `The probability stays high in the first ${percent}% of the image, then it drops: the hidden data ends there.`;
      $("analyze-size").textContent = `about ${formatBytes(Math.round(result.endPortion * capacityBytes(pixels)))}`;
      app.setEveStatus("found data", { found: true });
    } else if (rs >= RS_SUSPICIOUS) {
      $("analyze-headline").textContent = "Hidden data found";
      $("analyze-explanation").textContent = `The chi-square curve looks natural, but RS analysis estimates hidden bits in ${rsPercent}% of the values, spread over the whole image.`;
      $("analyze-size").textContent = `about ${formatBytes(Math.round(rs * capacityBytes(pixels)))}`;
      app.setEveStatus("found data", { found: true });
    } else {
      $("analyze-headline").textContent = "No sign of hidden data";
      $("analyze-explanation").textContent = "The pairs of values look natural and RS analysis finds no flipped bits. A short message or LSB matching can still hide here.";
      $("analyze-size").textContent = "–";
      app.setEveStatus("sees nothing");
    }

    const read = await extract(pixels, { width });
    const headerFound = read.status === "message" || read.status === "needs_password";
    if (!result.suspicious && rs < RS_SUSPICIOUS && headerFound) {
      $("analyze-headline").textContent = "Suspicious header";
      $("analyze-explanation").textContent = "The statistics look natural, but the first pixels hold the header of this demo. Only an Eve who knows the method can spot it.";
      app.setEveStatus("suspects data");
    }
    if (read.status === "message" && read.type === TYPE_IMAGE) {
      $("analyze-read").textContent = "Yes, a hidden image";
    } else if (read.status === "message" && read.type === TYPE_RANDOM) {
      $("analyze-read").textContent = "Yes, but it is random data";
    } else if (read.status === "message") {
      $("analyze-read").textContent = read.text ? `Yes: “${read.text.slice(0, 40)}${read.text.length > 40 ? "…" : ""}”` : "Yes";
    } else if (read.status === "needs_password") {
      $("analyze-read").textContent = "No, encrypted";
    } else {
      $("analyze-read").textContent = "No readable header";
    }
  }

  drawPlot($("analyze-plot"), null, null, 0);
  const info = $("eve-info");
  $("analyze-info").addEventListener("click", () => info.showModal());
  $("eve-info-close").addEventListener("click", () => info.close());
  info.addEventListener("click", (event) => {
    const box = info.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (outside) info.close();
  });
  $("analyze-file").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      await analyze(await loadImage(file), file.name);
    } catch {
      $("analyze-image-info").textContent = "This file could not be read as an image.";
    }
  });
  $("analyze-from-hide").addEventListener("click", async () => {
    const image = await loadImage(app.stego.blob);
    await analyze(image, "stego.png from Hide", app.stego.coverPixels);
  });
  app.events.addEventListener("stego", () => { $("analyze-from-hide").disabled = false; });
  for (const button of document.querySelectorAll("[data-channel]")) {
    button.addEventListener("click", () => {
      channel = button.dataset.channel;
      for (const other of document.querySelectorAll("[data-channel]")) other.setAttribute("aria-pressed", String(other === button));
      drawPlane();
    });
  }
  for (const button of document.querySelectorAll("[data-plane]")) {
    button.addEventListener("click", () => {
      bit = Number(button.dataset.plane);
      for (const other of document.querySelectorAll("[data-plane]")) other.setAttribute("aria-pressed", String(other === button));
      drawPlane();
    });
  }
}
