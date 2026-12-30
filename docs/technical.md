# Technical specification

This document describes how we build the demo described in the [feature specification](features.md).

## Embedding

We embed the message with least significant bit (LSB) replacement, the simplest spatial method, which all our references describe:

- **Bits.** We use one bit in each of the red, green and blue values and leave the alpha value untouched, which gives 3 bits per pixel.
- **Pixels.** We use only fully opaque pixels, because the browser canvas rounds the color values of transparent pixels.
- **Order.** We visit the pixels row by row from the top left and write the most significant bit of each byte first.
- **Changed bits only.** We change only the bits that carry the message and leave the rest of the image identical, rather than clearing every LSB first, as the *Steganography Online* demo does.
- **Text.** We encode the message as UTF-8, so letters such as *č* and *ą* survive, and show the decoded message as plain text, never as HTML.
- **Output.** The stego image is always a PNG.

The message starts with a **header** of 8 bytes, which tells the Extract tab what follows:

| Field | Purpose |
|---|---|
| Signature | 2 bytes, the letters *ST*, which mark an image made by our demo |
| Version | 1 byte, currently 1, so the format can change later |
| Flags | 1 byte: bit 0 says whether the message is encrypted, and bits 1 and 2 give the type, which is text, an image or random filler |
| Length | 4 bytes, the length of the message in bytes |

With the flags, the Extract tab can tell *no hidden message*, *wrong password* and *this message needs a password* apart. A missing signature, a length of 0 or a length above the capacity all mean that there is no message. We store no file name, timestamp or checksum, because the encryption already detects a wrong password.

In normal mode the header sits in the first pixels in plain view, so Eve can spot the signature. This follows Kerckhoffs's principle: the format is public and only the password is secret. In randomized mode the password scatters the header together with the message, as in the key based permutation of Ogiela and Koptyra.

## Encryption

We encrypt with the Advanced Encryption Standard (AES) in Galois/Counter Mode (AES-GCM) through the Web Crypto API, which every modern browser includes:

- **Key.** We derive the key from the password with PBKDF2-HMAC-SHA-256 and 600,000 iterations. The iteration count is a parameter, so the tests can use fewer and stay fast.
- **Layout.** A random 16 byte salt and a 12 byte initialization vector come before the ciphertext, and the authentication tag adds 16 bytes, so encryption adds 44 bytes in total.
- **Wrong password.** A wrong password fails the authentication tag, which gives a clean *wrong password* result rather than garbled text.

The capacity check counts only the opaque pixels and includes the header and the encryption overhead, and it counts the message in UTF-8 bytes while the user types, where an emoji takes 4 bytes.

## Images

- **Loading.** We load images so that the browser does not change any pixel value, without premultiplied alpha and without color profile conversion.
- **Self test.** At startup we write a known pattern to a canvas and read it back. If the pixels change, as in recent Safari versions, which add noise to canvas data, or in Firefox private windows, the page shows a warning bar that asks the user to open it in Chrome.
- **Resizing.** We shrink only the cover image, once, to at most 1,920 px on the long side, and say so, for example *resized from 4,032 × 3,024 to 1,920 × 1,440*. The MSE and PSNR then compare the stego image with the resized cover. We never resize a stego image, because that would destroy the message.
- **Optional PNG codec.** A small PNG reader and writer of our own would let us handle stego images without the canvas at all.

## Measures and attacks

- **MSE and PSNR.** We compute the mean squared error (MSE) over the red, green and blue values and the peak signal-to-noise ratio (PSNR) with a maximum value of 255. Identical images give an MSE of 0, which we show as a PSNR of ∞.
- **Chi-square attack.** We follow Westfeld and Pfitzmann: one histogram pooled over the red, green and blue values, the pairs of values 2k and 2k + 1, and pairs with an expected count below 5 left out. We test growing portions of the image in steps of 1%, in scan order, because Eve cannot know the embedding order. We implement the chi-square probability ourselves and test it against values from SciPy.
- **Verdict.** The image is suspicious when the mean probability of the first 10 steps of the growing curve is at least 0.2. Clean demo images stay below 0.05, while half the capacity in scan order stays above 0.25. To find where the data ends, we also test each 1% of the image on its own and take the end of the run of steps with a probability of at least 0.2 from the start, forgiving a single clean step. The growing curve alone would overshoot the end, because a portion that mixes embedded and clean values still looks embedded for a while. Randomized embedding gives a curve without a drop, and the verdict says that this attack cannot catch it.
- **RS analysis.** We follow Fridrich, Goljan and Du: groups of 4 horizontally neighboring opaque pixels per color channel, the mask [0, 1, 1, 0] and its negative, and the smoothness of a group as the sum of absolute differences between neighbors. The counts of regular and singular groups, before and after flipping all last bits, give a quadratic equation whose smaller root estimates the share of values with hidden bits. Above 0.1, the verdict reports hidden data even when the chi-square curve looks natural. On the demo images, clean images and LSB matching give at most 0.02, while randomized embedding of 25% and 50% gives estimates within 0.06 of the truth.
- **SSIM.** We compute the structural similarity index on the brightness of both images, in windows of 8 × 8 pixels moved by 4 pixels at a time, with the usual constants.
- **Plots.** We draw the plots as SVG, which stays sharp on a projector.

For the optional features:

- **Randomized embedding.** A seeded random generator shuffles the bit positions. The seed comes from the password with a fixed salt of the app, separate from the AES key, which uses the random salt inside the message. Randomized mode always encrypts.
- **Multiple messages.** In the false steganography version, the decoy is a plain message in the lowest bits in scan order, and the real message is encrypted and written into the second lowest bit of red or blue at pixels chosen by the password, rather than by a hash of the decoy as in the paper, so finding the decoy does not reveal the real message. With a password, the Extract tab first looks behind the decoy, then for a scattered message.
- **Image in image.** We follow the method of the *Hiding an image inside another* reference, which puts the top 4 bits of each value of the hidden image into the lowest 4 bits of the cover, a fixed split as in most tutorials. As in the reference, each hidden pixel goes to the cover pixel at the same position, so the hidden image shows up in the LSB planes, where Eve can see it by eye. The header and the width and height of the hidden image come first, one bit per value as usual, and the hidden image starts on the row below them. A hidden image larger than that area is shrunk to fit, keeping its aspect ratio. Extraction puts each 4 bits back as the top bits and fills the rest with the middle value 8, so the image comes back with 16 levels per color. This mode uses neither encryption nor scattering, because the point is to see the hidden image. Cameraman hidden in the hats gives a PSNR of 33.5 dB and an SSIM of 0.96, compared with more than 60 dB for a short message, so the cover gets visibly noisier.

## Repository

The repository stays simple, with standard folders and nothing extra. Its layout combines web and Python conventions, because we both work mostly in Python:

```
index.html            entry page, at the top because GitHub Pages needs it there
src/                  all code
  main.js             tab switching and passing images between tabs
  image_io.js         loading, resizing and saving images
  stego.js            hiding and extraction
  crypto.js           AES encryption
  analysis.js         MSE, PSNR, LSB plane and chi-square attack
  style.css           theme
  tabs/               hide.js, extract.js, analyze.js and shared helpers in common.js
assets/images/        demo images
docs/                 specifications and layouts
tests/                test_*.js unit tests, helpers.js and a small PNG reader
tests/e2e/            browser tests
playwright.config.js  browser test setup
package.json          test commands, with Playwright as the only development dependency
README.md
LICENSE
cryptography-and-security-projects-2026-27.pdf   the course's list of projects
```

- **Plain JavaScript.** We use JavaScript modules without a framework or a build step, so GitHub Pages serves the files as they are.
- **Pure modules.** The modules `stego.js`, `crypto.js` and `analysis.js` work only on pixel arrays, without the canvas or the page, so Node can test them. Only `image_io.js` and the tabs touch the page.
- **Naming.** File names use snake_case, each module has one job and each function has a short doc comment.
- **Unit tests.** We use the test runner built into Node 22 or newer, with `"test": "node --test \"tests/test_*.js\""` and `"type": "module"` in `package.json`. The tests cover every module, not only the round trip, and run the attacks on the PNG demo images.
- **Browser tests.** Playwright, our only development dependency, runs the three tabs on every demo image in Chromium, Firefox, WebKit and an emulated phone. The browsers download once with `npx playwright install`.
- **Local server.** Modules do not load from a file opened directly, so we run the page with `python -m http.server`.

## Browsers and screens

- **Desktop.** We focus on Chrome. Firefox should also work, without special effort.
- **Phones.** After the core works, we support phones, Android and iOS where possible, with Chrome as the recommended browser. Every iOS browser uses the Safari engine, which adds noise to canvas data, so iOS needs extra care.
- **Screen sizes.** The layout adapts to different screen sizes, which we check in the device mode of the Chrome developer tools.

## Demo images

We bundle 5 test images from the sample data of scikit-image, which are free to share and give no false alarm in the chi-square attack. The set includes one image with transparent areas, which shows the skipped pixels, and one with a large clear sky. The [list of demo images](../assets/images/README.md) gives their sources and licenses, and explains which popular images we left out and why.
