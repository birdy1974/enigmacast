import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: ["3333-i7qtiauxhl2uuq0007is8.e2b.app"],
  serverExternalPackages: ["qrcode", "pg", "basic-ftp"],
  agentRules: false,
  experimental: { agentUpgrade: false, proxyClientMaxBodySize: "310mb" },
};

export default nextConfig;
