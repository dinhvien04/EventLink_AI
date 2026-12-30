import type { MouseEvent } from "react";

// Leave native link behaviour and Next navigation intact, even on a slow connection.
export function transitionArtwork(e: MouseEvent<HTMLElement>) {
  if (
    e.button !== 0 ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.altKey ||
    !(e.target instanceof Element)
  )
    return;
  const image = e.target
    .closest("a[data-art-link]")
    ?.querySelector<HTMLImageElement>("img[data-event-art]");
  if (
    !image?.naturalWidth ||
    !image.animate ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const rect = image.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const cover = new Image();
  cover.alt = "";
  cover.src = image.currentSrc;
  Object.assign(cover.style, {
    position: "fixed",
    zIndex: "40",
    objectFit: "cover",
    pointerEvents: "none",
    left: rect.left + "px",
    top: rect.top + "px",
    width: rect.width + "px",
    height: rect.height + "px",
    maxWidth: "none",
    transformOrigin: "center",
  });
  document.body.append(cover);
  const dx = (innerWidth - rect.width) / 2 - rect.left;
  const dy = (innerHeight - rect.height) / 2 - rect.top;
  const scale = Math.max(innerWidth / rect.width, innerHeight / rect.height);
  const flight = cover.animate(
    [
      { transform: "none", borderRadius: "16px" },
      {
        transform: "translate(" + dx + "px," + dy + "px) scale(" + scale + ")",
        borderRadius: "0",
        opacity: 0.89,
        offset: 0.72,
      },
      {
        transform: "translate(" + dx + "px," + dy + "px) scale(" + scale + ")",
        opacity: 0,
      },
    ],
    { duration: 540, easing: "cubic-bezier(.35,0,.25,1)" },
  );
  flight.onfinish = flight.oncancel = () => cover.remove();
}
