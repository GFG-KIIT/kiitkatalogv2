import type { NextConfig } from "next";

const r2_read_url_ttl = parseInt(process.env.R2_READ_URL_TTL || "18000", 10);

/**
 * Calculates optimal Next.js cacheLife profile values for presigned URLs.
 * 
 * @param totalExpirySeconds The total lifespan of the generated URL (e.g., 18000 for 5 hours)
 * @returns An object containing stale, revalidate, and expire values
 */
function getPresignedUrlCacheProfile(totalExpirySeconds: number) {
  // Ensure we don't calculate negative or non-sensical values
  if (totalExpirySeconds <= 0) {
    return { stale: 0, revalidate: 0, expire: 0 };
  }
  return {
    // 10% of total time: How long the browser caches it.
    stale: Math.floor(totalExpirySeconds * 0.1),
    // 60% of total time: Triggers a background refresh on the server.
    revalidate: Math.floor(totalExpirySeconds * 0.6),
    // 80% of total time: The absolute maximum time it lives on the server.
    // Leaves a guaranteed 20% safety buffer for the user to finish their download!
    expire: Math.floor(totalExpirySeconds * 0.8),
  };
}


const nextConfig: NextConfig = {
  /* config options here */
    cacheLife :{
        r2ReadURL: getPresignedUrlCacheProfile(r2_read_url_ttl)
    },
};

export default nextConfig;
