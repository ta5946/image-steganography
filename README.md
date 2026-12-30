# Cryptography Project: Image Steganography

A small web demo of **image steganography**, the practice of hiding a message inside an image so that nobody notices it is there. We are building it for the Cryptography and Security course (academic year 2026/27, topic 9) as a program implementation by a group of two, with evaluation due in mid-January 2027.

**Why hide a message in an image?** Encryption hides what a message says, but a stream of ciphertext still shows that a secret is being sent. Steganography hides that there is a message at all, which is why the two are often combined, as the [survey of Cheddad et al.](https://doi.org/10.1016/j.sigpro.2009.08.010) describes. Images make good covers, because people share them in huge numbers and their natural noise hides small changes to the pixel values.

The demo hides a short, optionally encrypted message in an image, extracts it again, shows that the change is invisible to the human eye, and then detects it with a statistical attack.

**Status:** version 1.0 of the demo runs at [ta5946.github.io/image-steganography](https://ta5946.github.io/image-steganography/) with all core and optional features: randomized embedding, LSB matching, the false steganography of Ogiela and Koptyra, image in image, RS analysis and SSIM.

## How it works

Each pixel of an image stores a red, a green and a blue value between 0 and 255. We replace the last bit of each value, the **least significant bit (LSB)**, with one bit of the message. This changes a value by at most 1, for example a red value of 154 (`10011010`) becomes 155 (`10011011`), which no human eye can see.

| Property | Value |
|---|---|
| Bits hidden per pixel | 3, one per color channel |
| Largest change to a color value | ±1 out of 255 |
| Capacity of a 1,000 × 1,000 image | about 375 KB, far more than a short message needs |
| Expected peak signal-to-noise ratio (PSNR) at full capacity | about 51 dB, above the 40 dB threshold for invisible changes |

The PSNR value is theoretical rather than measured: on average half of the LSBs already match the message bits, so a full image gives a mean squared error (MSE) of 0.5 and a PSNR of 10 · log10(255² / 0.5) ≈ 51.1 dB. Both measures are explained in step 3 of the plan.

## Plan

1. **Hide and extract.** We embed a text message in the LSBs and read it back. We store a short header with the message length before the message, so extraction knows when to stop. The stego image is always a PNG, because lossy JPEG compression would destroy the hidden bits, while the cover image can also be a JPEG. We embed only in fully opaque pixels, because the browser canvas rounds the color values of transparent pixels, which would destroy the hidden bits as well. The message is plain text, preferably funny, such as *"The cake is a lie."*.
2. **Encrypt.** If the user enters a password, we encrypt the message with the Advanced Encryption Standard (AES) before embedding it, using the Web Crypto API that is built into every modern browser, so no extra library is needed. Steganography hides that a message exists, while encryption hides what it says. An encrypted message is therefore unreadable without the password, but the attack in step 4 still detects it.
3. **Show it is invisible.** We place the original and the stego image side by side, where they look identical. We back this with two standard measures: the MSE, which is the average squared difference between the pixel values of the two images, and the PSNR, which compares that error with the largest possible pixel value on a logarithmic scale in decibels. A PSNR above about 40 dB is commonly considered invisible. An amplified view of the LSB plane then makes the hidden data visible where the eye cannot see it.
4. **Attack.** We run the **chi-square attack**, which detects LSB embedding statistically. Embedding makes the counts of each pair of values, such as 154 and 155, nearly equal, which rarely happens in natural images. A single test over the whole image would miss a short message, because the few changed values disappear among millions of unchanged ones. We therefore test growing portions from the start of the image, the first 1%, the first 2% and so on, as in the original attack. The demo plots the detection probability against the tested portion, which stays high where the message sits and drops where it ends, compared with a low curve for the clean image. Our short message fills only about 60 pixels, while 1% of a 1,000 × 1,000 image is already 10,000, so for the attack demo we fill 25% to 100% of the image with random looking data, using the fill buttons of the Hide tab.

## Web UI

The demo is a static web page hosted on GitHub Pages. GitHub Pages serves only static files, so all processing runs in the browser with JavaScript and the HTML canvas, rather than on a Python server. This also means uploaded images never leave the user's computer.

| Tab | You give it | You get back |
|---|---|---|
| **Hide** | A PNG or JPEG image, a message, random data or a second image, and an optional password | The stego image to download, side by side with the original, with MSE, PSNR and SSIM |
| **Extract** | A stego image and the password, if one was used | The hidden message or image |
| **Analyze** | The stego image from the Hide tab, or an uploaded image | The LSB plane view, the chi-square detection plot, RS analysis and a verdict |

## Scope

The first version covers the core features, which together show hiding, encryption, invisibility and detection. Optional features, such as randomized embedding, LSB matching and the false steganography of Ogiela and Koptyra, come on top, and all of them are built. The full list of core, optional and out of scope features is in the [feature specification](docs/features.md).

## Docs

- **[Feature specification](docs/features.md).** What the demo does: the core, optional and out of scope features.
- **[Technical specification](docs/technical.md).** How we build it: the embedding, header, encryption, attacks, repository layout and supported browsers.
- **[Style specification](docs/style.md).** How it looks: the screen layouts in [docs/layouts](docs/layouts), the theme and its backup.

## Development

The page needs no build step, but JavaScript modules do not load from a file opened directly, so we serve the folder locally:

```
python -m http.server 8123
```

The unit tests need Node 22 or newer and no packages. The browser tests need Playwright, which downloads its browsers once:

```
npm test
npm install
npx playwright install
npm run test:e2e
```

The browser tests can also check the live site with `BASE_URL=https://ta5946.github.io/image-steganography/ npm run test:e2e`.

## Team

| Member | Role | Responsibilities |
|---|---|---|
| **Claude** | Project manager | Writes plans, sets deadlines, implements nothing and takes credit for everything |
| **Alice** (Tjaš) | Steganographer | Embedding, extraction, encryption, and the Hide and Extract tabs |
| **Eve** (Alex) | Steganalyst | MSE, PSNR, the LSB plane view, the chi-square attack and the Analyze tab |

Alice and Eve share deployment to GitHub Pages, testing on a few sample images and preparing the live demo.

## TODO

- [x] **Overview papers (26 October 2026).** Find survey papers on image steganography and steganalysis, and add the best ones to the references.

## References

- **[Simple Image Steganography in Python](https://hackernoon.com/simple-image-steganography-in-python-18c7b534854f).** Andrew Scott, HackerNoon, 2018. Explains LSB embedding, why it needs lossless formats such as PNG and how to estimate the capacity of an image.
- **[Steganography: Hiding an image inside another](https://medium.com/data-science/steganography-hiding-an-image-inside-another-77ca66b2acb1).** Kelvin Salton do Prado, Towards Data Science, 2018. Hides a whole image in the low bits of another, which shows visually why changes to the low bits go unnoticed.
- **[Steganography: How to Hide Text in Images Using JavaScript](https://hackernoon.com/steganography-how-to-hide-text-in-images-using-javascript).** Andrii Romasiun, HackerNoon, 2024. Implements LSB embedding in the browser with the HTML canvas, which is the approach our GitHub Pages demo uses.
- **[Steganography Online](https://stylesuxx.github.io/steganography/).** stylesuxx, GitHub Pages, 2014. Hides and extracts a text message in a static web page with its [source code](https://github.com/stylesuxx/steganography) on GitHub, which is the same setup as our Hide and Extract tabs.
- **[False and multi-secret steganography in digital images](https://doi.org/10.1007/s00500-015-1728-z).** Marek R. Ogiela and Katarzyna Koptyra, Soft Computing, 2015. Hides several messages in one image, including a false one, so that the real message stays secret even if a hidden message is found.
- **[Image Steganography and Steganalysis: Concepts and Practice](https://doi.org/10.1007/978-3-540-24624-4_3).** Rajarathnam Chandramouli, Mehdi Kharrazi and Nasir Memon, International Workshop on Digital Watermarking, 2003. Explains why LSB embedding evens out the counts within each pair of values, which is the idea behind the chi-square attack in step 4 of our plan.
- **[Digital image steganography: Survey and analysis of current methods](https://doi.org/10.1016/j.sigpro.2009.08.010).** Abbas Cheddad, Joan Condell, Kevin Curran and Paul Mc Kevitt, Signal Processing, 2010. Surveys the main image steganography methods, including LSB embedding, and measures their distortion with MSE and PSNR, as in step 3 of our plan.
- **[Image Steganography Approaches and Their Detection Strategies: A Survey](https://doi.org/10.1145/3694965).** Meike Helena Kombrink, Zeno J. M. H. Geradts and Marcel Worring, ACM Computing Surveys, 2024. A recent survey of both hiding and detection, which calls LSB the easiest method to implement but the least secure and covers stronger attacks such as RS analysis.

## License

Released under the [MIT License](LICENSE).
