import type { NextConfig } from "next";

const r2Host = (() => {
  try {
    return new URL(process.env.R2_PUBLIC_URL ?? "").hostname;
  } catch {
    return "";
  }
})();

const config: NextConfig = {
  poweredByHeader: false,
  // Uploads (slips, covers, report screenshots) travel inside Server Actions, whose default limit is 1 MB.
  experimental: {
    serverActions: { bodySizeLimit: "40mb" },
    optimizePackageImports: ["lucide-react"],
    turbopackFileSystemCacheForDev: true,
  },
  serverExternalPackages: ["mongoose", "bcryptjs", "nodemailer", "puppeteer-core", "@sparticuz/chromium"],
  // The PDF route needs the browser binary and the logos/font that are read from disk at run time.
  outputFileTracingIncludes: { "/api/pdf/[kind]/[id]": ["./node_modules/@sparticuz/chromium/bin/**", "./public/pdf/**"] },
  images: { remotePatterns: r2Host ? [{ protocol: "https", hostname: r2Host }] : [] },
  // Basic browser protections on every page. The PDF previews are framed by the app itself, so framing is allowed from the same site only.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      ],
    }];
  },
};

export default config;
