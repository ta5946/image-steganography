/**
 * Small helpers that all three tabs share: file drops and number formatting.
 */

/**
 * Connects a drop zone and its file input, and calls onFile with the chosen file.
 */
export function onImageDrop(zone, onFile) {
  const input = zone.querySelector("input[type=file]");
  input.addEventListener("change", () => {
    if (input.files[0]) onFile(input.files[0]);
    input.value = "";
  });
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("dragging");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragging"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("dragging");
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  });
}

/** Formats a number with thousands separators, for example 98,304. */
export function formatNumber(value) {
  return value.toLocaleString("en-US");
}

/** Formats a PSNR value, with ∞ for identical images. */
export function formatPsnr(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)} dB` : "∞ dB";
}
