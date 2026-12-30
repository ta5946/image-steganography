/**
 * End-to-end tests of the three tabs in a real browser, on every demo image.
 */

import { test, expect } from "@playwright/test";

const SAMPLES = ["hats.png", "cameraman.png", "hubble_deep_field.jpg", "retina.jpg", "rocket.jpg", "rocket_round.png"];
const MESSAGE = "Meet me under the Wawel dragon at nine. Žaba čaka 🙂";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => document.documentElement.dataset.selfTest);
});

test("the browser keeps pixel values unchanged", async ({ page }) => {
  await expect(page.locator("html")).toHaveAttribute("data-self-test", "passed");
  await expect(page.locator("#warning")).toBeHidden();
});

/** Switches to random data and picks a share of the capacity. */
async function fill(page, share) {
  await page.click("[data-mode='random']");
  await page.click(`[data-fill='${share}']`);
}

/** Hides the message with an optional password and waits for the result. */
async function hideMessage(page, sample, password = "") {
  await page.selectOption("#hide-sample", sample);
  await expect(page.locator("#hide-image-info")).toContainText(sample);
  await page.fill("#hide-message", MESSAGE);
  await page.fill("#hide-password", password);
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("Hidden", { timeout: 30_000 });
}

/** Extracts with a password in the Extract tab and returns the badge text. */
async function extractWith(page, password) {
  await page.fill("#extract-password", password);
  await page.click("#extract-button");
  await expect(page.locator("#extract-badge")).not.toHaveText("Working", { timeout: 30_000 });
  return page.locator("#extract-badge").textContent();
}

for (const sample of SAMPLES) {
  test(`round trip through the stego PNG on ${sample}`, async ({ page }) => {
    await hideMessage(page, sample, "dragon");
    await expect(page.locator("#hide-psnr")).toHaveText(/dB/);
    await expect(page.locator("#hide-ssim")).toHaveText(/^(0\.99|1\.00)/);
    await page.click("#tab-extract");
    await page.click("#extract-from-hide");
    expect(await extractWith(page, "")).toBe("Locked");
    await expect(page.locator("#extract-type")).toHaveText("Text");
    await expect(page.locator("#extract-encrypted")).toHaveText("Yes");
    await expect(page.locator("#extract-size")).toHaveText(/^\d+ bytes$/);
    await expect(page.locator("#extract-version")).toHaveText("1");
    expect(await extractWith(page, "wawel")).toBe("Wrong password");
    expect(await extractWith(page, "dragon")).toBe("Found · text · decrypted");
    await expect(page.locator("#extract-message")).toContainText(MESSAGE);
  });

  test(`Eve gives no false alarm on the clean ${sample}`, async ({ page }) => {
    await page.click("#tab-analyze");
    await page.setInputFiles("#analyze-file", `assets/images/${sample}`);
    await expect(page.locator("#analyze-headline")).toHaveText("No sign of hidden data", { timeout: 30_000 });
    await expect(page.locator("#analyze-read")).toHaveText("No readable header");
  });

  test(`Eve finds half the capacity of random data in ${sample} and where it ends`, async ({ page }) => {
    await page.selectOption("#hide-sample", sample);
    await fill(page, 0.5);
    await page.click("#hide-button");
    await expect(page.locator("#hide-status")).toContainText("Hidden", { timeout: 30_000 });
    await page.click("#tab-analyze");
    await page.click("#analyze-from-hide");
    await expect(page.locator("#analyze-headline")).toHaveText("Hidden data found", { timeout: 30_000 });
    await expect(page.locator("#analyze-explanation")).toContainText(/first (4[5-9]|5[0-5])%/);
    await expect(page.locator("#analyze-read")).toHaveText("Yes, but it is random data");
  });
}

test("Eve reads an unencrypted message and not an encrypted one", async ({ page }) => {
  await hideMessage(page, "cameraman.png");
  await page.click("#tab-analyze");
  await page.click("#analyze-from-hide");
  await expect(page.locator("#analyze-read")).toContainText("Yes: “Meet me", { timeout: 30_000 });
  await page.click("#tab-hide");
  await page.fill("#hide-password", "dragon");
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("encrypted", { timeout: 30_000 });
  await page.click("#tab-analyze");
  await page.click("#analyze-from-hide");
  await expect(page.locator("#analyze-read")).toHaveText("No, encrypted", { timeout: 30_000 });
});

test("a message that is too long cannot be hidden", async ({ page }) => {
  await page.selectOption("#hide-sample", "rocket.jpg");
  await expect(page.locator("#hide-image-info")).toContainText("rocket.jpg");
  await page.fill("#hide-message", "x".repeat(150_000));
  await expect(page.locator("#hide-capacity")).toContainText("Too long");
  await expect(page.locator("#hide-button")).toBeDisabled();
});

test("transparent pixels of the round rocket are skipped", async ({ page }) => {
  await page.selectOption("#hide-sample", "rocket_round.png");
  await expect(page.locator("#hide-image-info")).toContainText("transparent pixels skipped");
});

test("randomized embedding survives the round trip, fools the chi-square attack and RS analysis catches it", async ({ page }) => {
  await page.selectOption("#hide-sample", "hubble_deep_field.jpg");
  await page.fill("#hide-password", "dragon");
  await page.check("[data-order='scattered']");
  await fill(page, 0.5);
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("scattered", { timeout: 30_000 });
  await page.click("#tab-analyze");
  await page.click("#analyze-from-hide");
  await expect(page.locator("#analyze-headline")).toHaveText("Hidden data found", { timeout: 30_000 });
  await expect(page.locator("#analyze-explanation")).toContainText("RS analysis estimates hidden bits");
  await expect(page.locator("#analyze-rs")).toHaveText(/^(4[0-9]|5[0-9])% of values$/);
  await page.click("#tab-hide");
  await page.click("[data-mode='text']");
  await page.fill("#hide-message", MESSAGE);
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("scattered", { timeout: 30_000 });
  await page.click("#tab-extract");
  await page.click("#extract-from-hide");
  expect(await extractWith(page, "")).toBe("Nothing found");
  expect(await extractWith(page, "dragon")).toBe("Found · text · decrypted · scattered");
  await expect(page.locator("#extract-message")).toContainText(MESSAGE);
});

test("LSB matching survives the round trip and fools both attacks, but not the plain header", async ({ page }) => {
  await page.selectOption("#hide-sample", "rocket.jpg");
  await page.check("[data-change='matching']");
  await fill(page, 0.5);
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("LSB matching", { timeout: 30_000 });
  await page.click("#tab-analyze");
  await page.click("#analyze-from-hide");
  await expect(page.locator("#analyze-headline")).toHaveText("Suspicious header", { timeout: 30_000 });
  await page.click("#tab-extract");
  await page.click("#extract-from-hide");
  expect(await extractWith(page, "")).toBe("Found · random data");
  await expect(page.locator("#extract-type")).toHaveText("Random data");
  await expect(page.locator("#extract-size")).toHaveText(/^\d+ KB$/);
  await expect(page.locator("#extract-message .bytes")).toHaveText(/^([0-9a-f]{2} ){24}…$/);
});

test("scattering needs a password", async ({ page }) => {
  await expect(page.locator("[data-order='sequential']")).toBeChecked();
  await expect(page.locator("[data-change='replace']")).toBeChecked();
  await expect(page.locator("[data-order='scattered']")).toBeDisabled();
  await page.fill("#hide-password", "dragon");
  await expect(page.locator("[data-order='scattered']")).toBeEnabled();
  await page.check("[data-order='scattered']");
  await page.fill("#hide-password", "");
  await expect(page.locator("[data-order='sequential']")).toBeChecked();
});

test("false steganography: Eve reads the decoy, Bob reads the real message", async ({ page }) => {
  await page.selectOption("#hide-sample", "retina.jpg");
  await page.check("#hide-use-decoy");
  await page.fill("#hide-message", MESSAGE);
  await page.fill("#hide-decoy", "Shopping list: milk, eggs, bread.");
  await expect(page.locator("#hide-button")).toBeDisabled();
  await page.fill("#hide-password", "dragon");
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("behind a decoy", { timeout: 30_000 });
  await page.click("#tab-analyze");
  await page.click("#analyze-from-hide");
  await expect(page.locator("#analyze-read")).toHaveText("Yes: “Shopping list: milk, eggs, bread.”", { timeout: 30_000 });
  await page.click("#tab-extract");
  await page.click("#extract-from-hide");
  expect(await extractWith(page, "")).toBe("Found · text");
  await expect(page.locator("#extract-message")).toContainText("Shopping list: milk, eggs, bread.");
  expect(await extractWith(page, "dragon")).toBe("Found · text · decrypted · behind a decoy");
  await expect(page.locator("#extract-message")).toContainText(MESSAGE);
});

test("image in image: Bob sees the hidden image and Eve can see it too", async ({ page }) => {
  await page.selectOption("#hide-sample", "rocket.jpg");
  await expect(page.locator("#hide-image-info")).toContainText("rocket.jpg");
  await page.fill("#hide-password", "dragon");
  await page.click("[data-mode='image']");
  await expect(page.locator("#hide-password")).toBeDisabled();
  await expect(page.locator("#hide-password")).toHaveValue("");
  await expect(page.locator("#hide-button")).toBeDisabled();
  await page.selectOption("#hide-secret-sample", "cameraman.png");
  await expect(page.locator("#hide-secret-info")).toContainText("cameraman.png");
  await expect(page.locator("#hide-secret-preview")).toBeVisible();
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("as an image", { timeout: 30_000 });
  await expect(page.locator("#hide-psnr")).toHaveText(/^[2-4]\d\.\d+ dB$/);

  await page.click("#tab-extract");
  await page.click("#extract-from-hide");
  await page.click("#extract-button");
  await expect(page.locator("#extract-badge")).toHaveText("Found · image", { timeout: 30_000 });
  await expect(page.locator("#extract-message canvas.hidden-image")).toBeVisible();
  await expect(page.locator("#extract-type")).toHaveText("Image");
  await expect(page.locator("#extract-encrypted")).toHaveText("No");
  await expect(page.locator("#extract-size")).toHaveText(/^\d+ × \d+ px$/);
  await expect(page.locator("#extract-copy")).toBeDisabled();

  await page.click("#tab-analyze");
  await page.click("#analyze-from-hide");
  await expect(page.locator("#analyze-read")).toHaveText("Yes, a hidden image", { timeout: 30_000 });
});

test("Eve finds where three quarters of the capacity of random data end", async ({ page }) => {
  await page.selectOption("#hide-sample", "hats.png");
  await expect(page.locator("#hide-image-info")).toContainText("hats.png");
  await fill(page, 0.75);
  await page.click("#hide-button");
  await expect(page.locator("#hide-status")).toContainText("Hidden", { timeout: 30_000 });
  await page.click("#tab-analyze");
  await page.click("#analyze-from-hide");
  await expect(page.locator("#analyze-headline")).toHaveText("Hidden data found", { timeout: 30_000 });
  await expect(page.locator("#analyze-explanation")).toContainText(/first (7[0-9]|80)%/);
});

test("the info button explains what Eve can catch", async ({ page }) => {
  await page.click("#tab-analyze");
  await page.click("#analyze-info");
  await expect(page.locator("#eve-info")).toBeVisible();
  await expect(page.locator("#eve-info tbody tr")).toHaveCount(6);
  await page.click("#eve-info td >> nth=0");
  await expect(page.locator("#eve-info")).toBeVisible();
  await page.click("#eve-info-close");
  await expect(page.locator("#eve-info")).toBeHidden();
  await page.click("#analyze-info");
  await page.mouse.click(5, 5);
  await expect(page.locator("#eve-info")).toBeHidden();
});
