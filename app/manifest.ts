import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rusty Trivia",
    short_name: "Rusty Trivia",
    description: "A trivia road trip with Rusty, the little car with rust freckles and a taste for adventure.",
    start_url: "/",
    display: "standalone",
    background_color: "#9fd3f3",
    theme_color: "#8fc9ef",
    orientation: "portrait",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
