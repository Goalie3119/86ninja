# Gallery photos and videos

Drop build photos or videos in this folder and they show up in the "Recent Builds" slider on the site.

- Photos: JPG, PNG, WEBP, GIF and AVIF all work.
- Videos: MP4 works everywhere (MOV works on iPhones and Macs, so prefer MP4). Videos play
  silently on a loop when they're on screen; visitors can tap for sound.
- **Captions:** write them in `captions.txt` in this folder, one line per file:
  `01-gr86-headliner.jpg: 2025 GR86 — 1,000-star headliner`.
  A file without a line there gets its caption from the file name
  (`gr86-1000-star-headliner.jpg` shows as "Gr86 1000 Star Headliner").
- Files are shown in file-name order. To pick the order, start names with a number:
  `01-...jpg`, `02-...mp4`. The number isn't shown in the caption.
- Keep photos under about 1 MB and videos under about 10 MB so the page loads fast on phones.
  GitHub refuses single files over 100 MB.
