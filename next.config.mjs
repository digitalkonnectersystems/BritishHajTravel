import { SEO_REDIRECTS, DEAD_LINK_REDIRECTS } from "./seo-redirects.mjs";

/** @type {import("next").NextConfig} */
const nextConfig = {
  deploymentId:
    process.env.NEXT_DEPLOYMENT_ID ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    undefined,
  experimental: {
    // Keep this above the upload route's 100 MB file cap plus multipart overhead.
    proxyClientMaxBodySize: '110mb',
  },
  // async rewrites() {
  //   return [
  //     {
  //       source: '/media/:path*',
  //       destination: 'https://britishhajjtravel.com/media/:path*',
  //     },
  //   ];
  // },
  async redirects() {
    // Permanent SEO redirects for duplicate pages and expired offers (see seo-redirects.mjs).
    return [
      ...SEO_REDIRECTS.map(({ source, destination }) => ({ source, destination, statusCode: 301 })),
      // Dead links (404s) found by the site crawl and Search Console (see seo-redirects.mjs).
      ...DEAD_LINK_REDIRECTS.map(({ source, destination }) => ({ source, destination, statusCode: 308 })),
    ];
  },
  async rewrites() {
    return {
      afterFiles: [
        {
          source: '/images_BHT/:path*',
          destination: '/media/:path*',
        },
      ],
    };
  },
  images: {
    deviceSizes: [640, 750, 828, 1080, 1200, 1440, 1600, 1920, 2048, 3840],
    qualities: [60, 75],
    minimumCacheTTL: 31536000,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "cf.bstatic.com",
      },
      {
        protocol: "https",
        hostname: "encrypted-tbn0.gstatic.com",
      },
      {
        protocol: "https",
        hostname: "britishhajjtravel.com",
      },
      {
        protocol: "https",
        hostname: "media.britishhajjtravel.com",
      },
      {
        protocol: "https",
        hostname: "dks.com.pk",
      },
      {
        protocol: "https",
        hostname: "antiquewhite-stinkbug-399384.hostingersite.com",
      },
      {
        protocol: "https",
        hostname: "img.magnific.com",
      },
      {
        protocol: "https",
        hostname: "*.public.blob.vercel-storage.com",
      },
      // {
      //   protocol: "https",
      //   hostname: "staging.britishhajjtravel.com",
      // },
    ],
  },
};

export default nextConfig;
