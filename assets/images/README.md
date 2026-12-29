# Demo images

The demo images come from the sample data of [scikit-image](https://scikit-image.org/docs/stable/api/skimage.data.html), a standard collection of test images in image processing research and teaching. We picked images that are free to share and that give no false alarm in the chi-square attack.

| File | Content | Source and license |
|---|---|---|
| `cameraman.png` | A photographer with a camera, grayscale, 512 × 512 | Lav Varshney, CC0 |
| `coins.png` | Greek coins from Pompeii, grayscale, 384 × 303 | Brooklyn Museum, no known copyright restrictions |
| `hubble_deep_field.jpg` | The Hubble Deep Field, 1,000 × 872 | NASA, public domain |
| `rocket.jpg` | A Falcon 9 launch with a large clear sky, 640 × 427 | SpaceX, public domain |
| `rocket_round.png` | The rocket cut into a circle with transparent corners and a soft edge, 427 × 427 | Made by us from `rocket.jpg` |

The round rocket shows that the demo skips transparent and semi-transparent pixels, which make up about 31% of the image. The rocket photo is a JPEG, which shows that a JPEG cover works, while the stego image is always a PNG.

We left out three other popular images, the astronaut, the cat and the coffee cup, because the chi-square attack flags them even without a hidden message. Their histograms are so smooth that the pairs of values 2k and 2k + 1 already have nearly equal counts, which is a known limitation of the attack. We also left out a gravel texture, on which LSB matching does not defeat the attack, because the texture already has uneven counts between even and odd values that the ±1 changes smooth out.
