#!/usr/bin/env node
// s3-uri CLI — convert between s3:// URIs and HTTPS S3 URLs.
//
//   s3-uri s3://bucket/key [--style virtual|path] [--region us-east-1]
//   s3-uri https://bucket.s3.us-east-1.amazonaws.com/key   (reverse)

import { s3UriToHttps, reverseHttps } from "./index.js";

function parseArgs(argv) {
  const opts = { style: "virtual", region: "us-east-1" };
  let input = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--style") opts.style = argv[++i];
    else if (a === "--region") opts.region = argv[++i];
    else if (a === "-h" || a === "--help") opts.help = true;
    else if (!input) input = a;
  }
  return { input, opts };
}

const USAGE = `s3-uri — validate and convert s3:// URIs to safe HTTPS URLs (and back).

Usage:
  s3-uri s3://bucket/key [--style virtual|path] [--region us-east-1]
  s3-uri https://bucket.s3.us-east-1.amazonaws.com/key   (reverse to s3://)

Options:
  --style   virtual (default) or path — output URL style for forward conversion
  --region  AWS region for forward conversion (default: us-east-1)
  -h, --help
`;

function main() {
  const { input, opts } = parseArgs(process.argv.slice(2));
  if (opts.help || !input) {
    process.stdout.write(USAGE);
    process.exit(input ? 0 : 1);
  }
  try {
    if (input.startsWith("s3://")) {
      process.stdout.write(s3UriToHttps(input, opts) + "\n");
    } else {
      process.stdout.write(reverseHttps(input).s3Uri + "\n");
    }
  } catch (e) {
    process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
}

main();
