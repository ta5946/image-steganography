# Demo images

The demo images come from the sample data of [scikit-image](https://scikit-image.org/docs/stable/api/skimage.data.html) and the [Kodak image suite](https://r0k.us/graphics/kodak/), two standard collections of test images in image processing research and teaching. We picked images that are free to share and on which the attacks behave as expected: no false alarm on the clean image, and LSB matching stays hidden.

| File | Content | Source and license |
|---|---|---|
| `hats.png` | Colorful hats on a wall under a blue sky, 768 × 512 | Kodak image 3, released by Kodak for unrestricted use |
| `cameraman.png` | A photographer with a camera, grayscale, 512 × 512 | Lav Varshney, CC0 |
| `hubble_deep_field.jpg` | The Hubble Deep Field, 1,000 × 872 | NASA, public domain |
| `retina.jpg` | A photo of a healthy human retina, 1,411 × 1,411 | Mikael Häggström, CC0 |
| `rocket.jpg` | A Falcon 9 launch with a large clear sky, 640 × 427 | SpaceX, public domain |
| `rocket_round.png` | The rocket cut into a circle with transparent corners and a soft edge, 427 × 427 | Made by us from `rocket.jpg` |

The round rocket shows that the demo skips transparent and semi-transparent pixels, which make up about 31% of the image. Half of the images are JPEGs, which shows that a JPEG cover works, while the stego image is always a PNG.

We left out three other popular images, the astronaut, the cat and the coffee cup, because the chi-square attack flags them even without a hidden message. Their histograms are so smooth that the pairs of values 2k and 2k + 1 already have nearly equal counts, which is a known limitation of the attack. We also left out the coins, a small grayscale image on which randomized embedding of half the capacity sometimes trips the attack, and a gravel texture, on which LSB matching does not defeat the attack, because the texture already has uneven counts between even and odd values that the ±1 changes smooth out.

We also tried two images often used in image processing, the Mona Lisa and the parrots from the Kodak suite, and left both out. Wikimedia's copies of the Mona Lisa are sharpened, so RS analysis estimates hidden bits in about 37% of the values of the clean painting, while a smaller, smoother copy triggers the chi-square attack instead. The parrots have large flat, blurred areas, on which the chi-square attack caught LSB matching in about half of our runs.
