# Cinematic Concert Hero — review prototype

Route: `/concerts/preview` (isolated from the existing catalog, not indexed).
The links return to Concert Hub and the existing calendar. This is illustrative stock footage, not evidence of any listed concert or available tickets.

## Sources and license

Checked in the Pexels listing on 2026-12-29. Each listing displayed **Free**, and the [Pexels License](https://www.pexels.com/license/) permits editing and website usage without mandatory attribution. Credit is still displayed in the preview. Do not imply endorsement by people or brands in the footage, resell unmodified footage, or redistribute it as stock footage.

| Pexels ID | Creator | Original listing / content | Download |
|---|---|---|---|
| 30260817 | Zachary ZHANG | [Pink laser show](https://www.pexels.com/video/vibrant-pink-laser-light-show-at-night-event-30260817/) | 960×540 H.264, 10.000 s, 7,694,337 bytes |
| 13260866 | Mike Carter | [Fireworks over festival crowd](https://www.pexels.com/video/fireworks-on-festival-13260866/) | 960×540 H.264/AAC, 19.797 s, 4,565,093 bytes |
| 38892284 | Ike Unger | [Aerial concert crowd](https://www.pexels.com/video/aerial-night-view-of-large-outdoor-concert-crowd-38892284/) | 960×540 H.264, 26.026 s, 10,081,781 bytes |

All three were downloaded through the source's download control, probed with ffprobe, and visually checked via frames. The fireworks audio is **not** included in any delivered asset.

## Edit and delivery

- Single 30.00 s, 25 fps, H.264 MP4 with baked 0.8 s crossfades: laser → fireworks (8.4–9.2 s) → aerial (18.4–19.2 s) → laser (29.2–30 s). Laser resumes at its 0.8 s source position on loop, with no hard scene cut.
- Source trims: laser 0.8–10 s plus its first 0.8 s at the end; fireworks 1–11.8 s; aerial 3–14.6 s.
- Temporal smoothing (3 frames), reduced contrast and saturation, fixed dark scrim to soften intensity and protect text. This is not a certified photosensitivity/flash-safety assessment; reduced-motion and data saver use a still, and a pause control is available.
- Desktop: 960×540, 2,694,073 bytes. Mobile: 640×360, 1,432,497 bytes. Both contain only video; faststart MP4. WebP poster extracted from the laser footage.
- CSS gradient/depth composition plus pre-rendered transitions rather than GSAP or WebGL: one media decode, no extra animation runtime or GPU context. Video is mounted only when the hero enters the viewport and reduced motion/data saver are off; pauses off-screen and in hidden tabs; no third-party runtime media calls.
- Source images and all controls are distinct from the catalog; no backend, database, or search API changes.

## Review

`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e -- tests/ui/cinematic-hero.spec.ts`.

The Playwright spec covers actual local MP4 playback, loop wrap, mobile resource selection, keyboard, scoped axe, reduced motion/data saver, and request failure/retry. Desktop and mobile screenshots and navigation timings are captured by the spec. Performance figures from localhost or CI are not production field metrics.
