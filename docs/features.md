# Feature specification

This document lists what the demo does. It is one of three specification documents, next to the [technical specification](technical.md), which describes how we build it, and the [style specification](style.md), which describes how it looks.

The demo is a static web page on GitHub Pages, where all processing runs in the browser and no image leaves the user's computer. It follows the three characters of the classic steganography story, each with their own tab:

- **Hide (Alice).** Alice hides a text message in an image and downloads the stego image.
- **Extract (Bob).** Bob gets the message back from the stego image.
- **Analyze (Eve).** Eve attacks the stego image to detect that something is hidden.

The Extract and Analyze tabs have a **Use image from Hide** button that loads Alice's last stego image, so the live demo needs no download and upload in between. Uploading an image stays possible in every tab.

## Core

The core features together show hiding, encryption, invisibility and detection, which is the full story of the demo:

- **Hide.** We embed the message in the least significant bits (LSBs) of the red, green and blue values, only in fully opaque pixels. The cover image can be a PNG or a JPEG, and the stego image is always a PNG, which the user downloads with a **Download stego PNG** button. A short note next to it says to send the file as a document rather than as a photo, because messaging apps recompress photos, which destroys the message.
- **Extract.** We read the message back and show one of four clear results: the message, *no hidden message*, *wrong password* or *this message needs a password*. Above the result, the Extract tab shows what the header says: the type of the message, whether it is encrypted, its size and the format version.
- **Encryption.** The user can enter a password, which encrypts the message with the Advanced Encryption Standard (AES) before embedding.
- **Capacity check.** The Hide tab shows how much of the image the message uses and refuses a message that does not fit.
- **Invisibility.** The Hide tab shows the cover and the stego image side by side, with the mean squared error (MSE) and the peak signal-to-noise ratio (PSNR) between them, each with a one line explanation.
- **LSB plane view.** The Analyze tab shows the amplified LSB plane, where the hidden data becomes visible to the eye, for each color channel or all three, and also the second lowest bit.
- **Chi-square attack.** The Analyze tab plots the chi-square detection probability over growing portions of the image, the first 1%, the first 2% and so on, next to a low curve for the cover before hiding when the image comes from the Hide tab, with a verdict line that reads the plot for the audience.
- **What Eve can catch.** An info button on Eve's verdict opens a table of every setup of the Hide tab and which of Eve's tools catches it: the chi-square attack, RS analysis, the LSB plane by eye and the header.
- **Can Eve read it?** The Analyze tab also tries an extraction without a password. Eve reads an unencrypted message straight out, while an encrypted one shows as unreadable, which shows what the encryption adds. When the attacks see nothing but the header is readable, the verdict only calls the image suspicious, because only an Eve who knows our method can spot the header.
- **Fill buttons.** Four buttons in the random data mode of the Hide tab fill 25%, 50%, 75% or 100% of the capacity with random looking data, so the chi-square curve shows clearly. The attack needs random looking data, because plain text gives a much weaker signal.
- **Demo images.** The page comes with a few bundled test images, so the demo works without the user's own pictures.
- **Browser check.** A self test at startup checks that the browser keeps pixel values unchanged. Some browsers add noise to images on purpose, which would destroy the hidden bits, so a warning bar then asks the user to open the page in Chrome.
- **Tests.** Automated tests cover hiding, extraction, encryption and the analysis, including round trips from message to stego image and back.
- **Basic design.** The page uses the chosen layouts and theme from the start, rather than a bare prototype.

## Optional

We add these features if time allows, in no particular order. All of them are built, with the decoy version of multiple messages.

- **Randomized embedding.** The password chooses where in the image the message goes, which hides it from the chi-square attack.
- **LSB matching.** We change a value by ±1 instead of replacing its last bit, which also defeats the chi-square attack.
- **Multiple messages.** We built the false steganography of Ogiela and Koptyra, the preferred of two versions, where a decoy message sits in the LSBs and the real, encrypted message sits in the second lowest bit of red or blue, at pixels chosen by the password. Eve's attack then finds the decoy, while the real message stays hidden. The alternative was plain multiple messages, each with its own password.
- **Image in image.** We hide a whole image inside another, as in the *Hiding an image inside another* reference. The Hide tab offers it as a third mode next to a text and random data, and the Extract tab shows the hidden image.
- **RS analysis.** A stronger attack that also detects randomized embedding.
- **SSIM.** The structural similarity index as a second invisibility measure next to the PSNR.
- **Design polish.** We refined the design after testing the page by hand on a desktop and a phone, for example with the mode switch of the Hide tab.

## Out of scope

- **Other hiding methods.** We embed only in the LSBs of the pixel values, not in JPEG data, the frequency domain or with adaptive or deep learning methods.
- **Offline backup.** The demo runs from GitHub Pages only.
- **Report and presentation.** We plan these once the demo works.
