// s3-uri — validate and convert s3:// URIs to safe HTTPS URLs (and back).
//
// Pure ESM, zero dependencies. All parsing is local — nothing is uploaded and
// no AWS credentials are ever required.

// ── bucket-name validation (AWS general-purpose bucket rules) ─────────────────

/**
 * Validate an S3 general-purpose bucket name.
 * @param {string} bucket
 * @returns {string|null} an error message, or null when the name is valid.
 */
export function validateBucket(bucket) {
  if (typeof bucket !== "string") return "bucket must be a string";
  if (bucket.length < 3 || bucket.length > 63) return "bucket must be 3–63 characters";
  if (!/^[a-z0-9.-]+$/.test(bucket)) return "bucket may only contain lowercase letters, numbers, '.' and '-'";
  if (!/^[a-z0-9]/.test(bucket) || !/[a-z0-9]$/.test(bucket)) return "bucket must start and end with a letter or number";
  if (/\.\./.test(bucket)) return "bucket must not contain two adjacent periods";
  if (/^\d+\.\d+\.\d+\.\d+$/.test(bucket)) return "bucket must not be formatted as an IP address";
  if (bucket.startsWith("xn--")) return "bucket must not start with the reserved prefix 'xn--'";
  if (bucket.startsWith("sthree-")) return "bucket must not start with the reserved prefix 'sthree-'";
  if (bucket.endsWith("-s3alias") || bucket.endsWith("--ol-s3")) return "bucket must not use a reserved suffix";
  return null;
}

/**
 * Return the regional S3 endpoint host for a region.
 * The regional form is always valid, so we emit it uniformly (including for
 * us-east-1, which also historically resolves via the region-less endpoint).
 * @param {string} region
 * @returns {string}
 */
export function endpointHost(region) {
  return `s3.${region}.amazonaws.com`;
}

/**
 * @typedef {Object} Converted
 * @property {string} bucket
 * @property {string} region
 * @property {string} rawKey
 * @property {string} encodedKey
 * @property {number} segments
 * @property {string} virtualHosted   virtual-hosted-style HTTPS URL
 * @property {string} pathStyle       path-style HTTPS URL
 * @property {boolean} dotWarning     true when the bucket name contains a dot
 */

/**
 * Parse and validate an s3://bucket/key URI and convert it to safe HTTPS URLs.
 * Requires the exact s3:// scheme, validates the bucket name, rejects empty and
 * path-traversal ("." / "..") key segments, and URL-encodes every path segment.
 * Throws on any invalid input.
 *
 * @param {string} s3Uri
 * @param {string} region e.g. "us-east-1"
 * @returns {Converted}
 */
export function parseS3Uri(s3Uri, region) {
  if (typeof s3Uri !== "string" || !s3Uri.startsWith("s3://")) {
    throw new Error(`expected an s3:// URI, got "${String(s3Uri).slice(0, 40)}"`);
  }
  if (!region) throw new Error("a region is required");

  const without = s3Uri.slice("s3://".length);
  const slashIdx = without.indexOf("/");
  if (slashIdx < 0) throw new Error("s3 URI is missing a key (expected s3://bucket/key)");

  const bucket = without.slice(0, slashIdx);
  const rawKey = without.slice(slashIdx + 1);

  const bucketErr = validateBucket(bucket);
  if (bucketErr) throw new Error(bucketErr);
  if (!rawKey) throw new Error("empty s3 key");

  const segments = rawKey.split("/");
  for (const seg of segments) {
    if (seg === "" || seg === "." || seg === "..") {
      throw new Error(`invalid s3 key segment: ${JSON.stringify(seg)}`);
    }
  }
  // Encode each segment, then rejoin with '/' (a legitimate S3 path separator).
  const encodedKey = segments.map(encodeURIComponent).join("/");
  const host = endpointHost(region);

  return {
    bucket,
    region,
    rawKey,
    encodedKey,
    segments: segments.length,
    // Virtual-hosted style is invalid over TLS when the bucket name has dots.
    virtualHosted: `https://${bucket}.${host}/${encodedKey}`,
    pathStyle: `https://${host}/${bucket}/${encodedKey}`,
    dotWarning: bucket.includes("."),
  };
}

/**
 * Convenience wrapper: parse an s3:// URI and return one HTTPS URL string.
 * @param {string} s3Uri
 * @param {Object} [opts]
 * @param {string} [opts.region="us-east-1"]
 * @param {"virtual"|"path"} [opts.style="virtual"]
 * @returns {string}
 */
export function s3UriToHttps(s3Uri, opts = {}) {
  const { region = "us-east-1", style = "virtual" } = opts;
  const v = parseS3Uri(s3Uri, region);
  return style === "path" ? v.pathStyle : v.virtualHosted;
}

/**
 * @typedef {Object} Reversed
 * @property {string} bucket
 * @property {string} key
 * @property {string|null} region  detected from the host, defaulting to us-east-1
 * @property {string} s3Uri
 */

/**
 * Reverse an HTTPS S3 URL back to an s3://bucket/key URI, detecting the region
 * from the host. Handles both virtual-hosted and path-style endpoints, with or
 * without a region and/or dualstack segment. Throws on any non-S3 URL.
 *
 * @param {string} url
 * @returns {Reversed}
 */
export function reverseHttps(url) {
  let u;
  try {
    u = new URL(String(url).trim());
  } catch {
    throw new Error("not a valid URL");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("expected an http(s) URL");
  const host = u.hostname;
  const path = decodeURIComponent(u.pathname.replace(/^\//, ""));

  // Virtual-hosted: <bucket>.s3[.<region>][.dualstack].amazonaws.com/<key>
  const vh = host.match(/^(.+?)\.s3[.-](?:dualstack\.)?(?:([a-z0-9-]+)\.)?amazonaws\.com$/);
  if (vh) {
    const bucket = vh[1];
    const region = vh[2] ?? "us-east-1";
    if (!path) throw new Error("URL has no key");
    const err = validateBucket(bucket);
    if (err) throw new Error(`derived bucket is invalid: ${err}`);
    return { bucket, key: path, region, s3Uri: `s3://${bucket}/${path}` };
  }

  // Path style: s3[.<region>].amazonaws.com/<bucket>/<key>
  const ps = host.match(/^s3[.-](?:dualstack\.)?(?:([a-z0-9-]+)\.)?amazonaws\.com$/);
  if (ps) {
    const region = ps[1] ?? "us-east-1";
    const firstSlash = path.indexOf("/");
    if (firstSlash < 0) throw new Error("path-style URL has no key after the bucket");
    const bucket = path.slice(0, firstSlash);
    const key = path.slice(firstSlash + 1);
    if (!key) throw new Error("URL has no key");
    const err = validateBucket(bucket);
    if (err) throw new Error(`derived bucket is invalid: ${err}`);
    return { bucket, key, region, s3Uri: `s3://${bucket}/${key}` };
  }

  throw new Error("host doesn't look like an S3 endpoint (expected *.amazonaws.com)");
}
