# Style specification

This document describes how the demo looks, next to the [feature specification](features.md) and the [technical specification](technical.md). The layout images in [layouts](layouts) show the structure of each screen as gray drafts with placeholder numbers, while the theme image shows the colors and type.

## Layouts

- **[Common page](layouts/common.png).** A header with the title and links, then a channel drawing where the stego PNG travels from Alice to Bob while Eve watches from above, then the Hide, Extract and Analyze tabs. We keep the channel band short, about 120 px, so a tab fits on one screen below it.
- **[Hide](layouts/hide.png).** Four steps in a row, choosing an image, writing the message, an optional password and hiding it, with the original and the stego image side by side below, next to the MSE, the PSNR and the download button. We picked this layout because it fits the screen height. The message step became a choice of what to hide, with a switch between a text, random data with fill buttons for 25%, 50%, 75% and 100% of the capacity, and an image, and the image step accepts JPEG as well as PNG. The password step offers two choices as radio buttons, the order of the bits, sequential or scattered, and the change of a value, replacing the last bit or ±1, so the default is always visible. Each measure gets a one line explanation of what it means.
- **[Extract](layouts/extract.png).** Two columns, the stego image and password on the left and the message or an error on the right, with all error states drawn in. Above the message, a row of facts shows what the header says, as in the verdict of the Analyze tab. We picked this layout because it fills the screen.
- **[Analyze](layouts/analyze.png).** A dashboard of four panels, the suspicious image, the LSB plane, the chi-square plot and Eve's verdict, which reads the plots for the audience. As in the Hide tab, the plot and each fact of the verdict get a short explanation of what they measure.

## Theme

We use one light theme, inspired by the muted look of Yeezy clothing and stores: sand and bone tones, tiny uppercase labels, square corners and no decoration. The [theme image](layouts/theme.png) shows it on a small version of the page, which is also available as a [web page](layouts/theme.html).

| Role | Color |
|---|---|
| Background | `#d8d0c2` |
| Panel | `#e3dcd0` |
| Text | `#26231f` |
| Muted text | `#5a5349` |
| Alice | `#8b6f52` |
| Bob | `#7c7f6a` |
| Success | `#4f5d3f` |
| Error | `#8e3b2a` |

The muted text is darker than in the theme image, so the small labels stay readable on a projector. The text uses Helvetica Neue with Arial as the fallback where it is missing, and numbers such as the PSNR use the monospaced IBM Plex Mono.

If this theme does not work out, we switch to a backup in the style of Vercel's dashboard, with a white background, black text, thin gray borders, black buttons and the Geist fonts, as the [backup theme image](layouts/backup_theme.png) shows. We build the backup only if we need it, together with a dark mode toggle, which suits its plain black and white look.

## Design rule

We avoid the most obvious signs of AI generated design, such as purple gradients, glow effects and the Inter font, as a soft rule. A polished result matters more, so the page should not look amateurish either.
