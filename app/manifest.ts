import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TrivTrek",
    short_name: "TrivTrek",
    description: "An endless trivia adventure with the transforming Trekker.",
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
