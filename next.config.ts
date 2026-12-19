import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["playwright", "playwright-core", "ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/articles/[id]/audio": ["./node_modules/ffmpeg-static/**/*"],
    "/api/voices/preview": ["./node_modules/ffmpeg-static/**/*"],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
