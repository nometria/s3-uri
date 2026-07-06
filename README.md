# s3-uri

Validate and convert `s3://` URIs to safe HTTPS URLs (and back).

Pure ESM, zero dependencies. All parsing happens locally — nothing is uploaded
and no AWS credentials are ever required. It enforces AWS general-purpose
bucket-naming rules, rejects empty and path-traversal (`.` / `..`) key segments,
and URL-encodes every path segment.

## Install

```sh
npm install s3-uri
```

Requires Node.js >= 18.

## Usage

```js
import { parseS3Uri, s3UriToHttps, reverseHttps, validateBucket } from "s3-uri";

// Forward: s3:// -> HTTPS
s3UriToHttps("s3://my-bucket/dir/file.tar.gz", { region: "us-east-1" });
// => "https://my-bucket.s3.us-east-1.amazonaws.com/dir/file.tar.gz"

s3UriToHttps("s3://my-bucket/dir/file.tar.gz", { region: "us-east-1", style: "path" });
// => "https://s3.us-east-1.amazonaws.com/my-bucket/dir/file.tar.gz"

// Full detail (both styles, encoded key, dot warning, segment count):
parseS3Uri("s3://my-bucket/a b/c.txt", "ap-south-1");
// => { bucket, region, rawKey, encodedKey, segments, virtualHosted, pathStyle, dotWarning }

// Reverse: HTTPS -> s3://
reverseHttps("https://my-bucket.s3.us-east-1.amazonaws.com/dir/file.txt");
// => { bucket: "my-bucket", key: "dir/file.txt", region: "us-east-1", s3Uri: "s3://my-bucket/dir/file.txt" }

// Just validate a bucket name (returns an error string, or null when valid):
validateBucket("my-bucket"); // => null
```

Path-traversal is rejected:

```js
s3UriToHttps("s3://my-bucket/../escape", { region: "us-east-1" });
// throws: invalid s3 key segment: ".."
```

> Note: virtual-hosted-style HTTPS URLs break TLS validation for bucket names
> that contain a dot. When `dotWarning` is true, prefer `style: "path"`.

## CLI

```sh
# Forward
s3-uri s3://my-bucket/dir/file.tar.gz --region us-east-1
# https://my-bucket.s3.us-east-1.amazonaws.com/dir/file.tar.gz

s3-uri s3://my-bucket/dir/file.tar.gz --style path --region ap-south-1
# https://s3.ap-south-1.amazonaws.com/my-bucket/dir/file.tar.gz

# Reverse
s3-uri https://my-bucket.s3.us-east-1.amazonaws.com/dir/file.txt
# s3://my-bucket/dir/file.txt
```

## API

- `parseS3Uri(s3Uri, region)` → `Converted` (throws on invalid input)
- `s3UriToHttps(s3Uri, { region?, style? })` → `string`
- `reverseHttps(url)` → `Reversed`
- `validateBucket(bucket)` → `string | null`
- `endpointHost(region)` → `string`

## Toolkit

`s3-uri` is part of a small toolkit of focused, dependency-free utilities. Each
does one thing well and ships as pure ESM.

## License

MIT
