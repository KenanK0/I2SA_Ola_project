import type { NextConfig } from "next";

// Export statique : aucune partie serveur, déployable sur Vercel tel quel
// et lançable hors ligne avec `npx serve out` (secours le jour de la soutenance).
const nextConfig: NextConfig = {
  output: "export",
  reactStrictMode: true,
  images: { unoptimized: true },
};

export default nextConfig;
