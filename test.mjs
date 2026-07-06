import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseS3Uri,
  s3UriToHttps,
  reverseHttps,
  validateBucket,
  endpointHost,
} from "./index.js";

test("forward: virtual-hosted URL", () => {
  assert.equal(
    s3UriToHttps("s3://my-bucket/dir/file.tar.gz", { region: "us-east-1" }),
    "https://my-bucket.s3.us-east-1.amazonaws.com/dir/file.tar.gz",
  );
});

test("forward: path-style URL", () => {
  assert.equal(
    s3UriToHttps("s3://my-bucket/dir/file.tar.gz", { region: "ap-south-1", style: "path" }),
    "https://s3.ap-south-1.amazonaws.com/my-bucket/dir/file.tar.gz",
  );
});

test("forward: per-segment URL encoding", () => {
  const v = parseS3Uri("s3://my-bucket/a b/c+d.txt", "us-east-1");
  assert.equal(v.encodedKey, "a%20b/c%2Bd.txt");
  assert.equal(v.segments, 2);
  assert.equal(v.rawKey, "a b/c+d.txt");
});

test("forward: dot warning for dotted bucket names", () => {
  const v = parseS3Uri("s3://my.dotted.bucket/key", "us-east-1");
  assert.equal(v.dotWarning, true);
});

test("reject: path-traversal key segment", () => {
  assert.throws(
    () => s3UriToHttps("s3://my-bucket/../escape", { region: "us-east-1" }),
    /invalid s3 key segment/,
  );
});

test("reject: empty key segment (double slash)", () => {
  assert.throws(() => parseS3Uri("s3://my-bucket/a//b", "us-east-1"), /invalid s3 key segment/);
});

test("reject: non-s3 scheme", () => {
  assert.throws(() => parseS3Uri("http://my-bucket/key", "us-east-1"), /expected an s3:\/\/ URI/);
});

test("reject: missing region", () => {
  assert.throws(() => parseS3Uri("s3://my-bucket/key", ""), /region is required/);
});

test("validateBucket: rules", () => {
  assert.equal(validateBucket("my-bucket"), null);
  assert.match(validateBucket("ab"), /3–63/);
  assert.match(validateBucket("MyBucket"), /lowercase/);
  assert.match(validateBucket("192.168.0.1"), /IP address/);
  assert.match(validateBucket("bad..dots"), /adjacent periods/);
  assert.match(validateBucket("xn--puny"), /xn--/);
});

test("endpointHost", () => {
  assert.equal(endpointHost("eu-west-1"), "s3.eu-west-1.amazonaws.com");
});

test("reverse: virtual-hosted URL", () => {
  const r = reverseHttps("https://my-bucket.s3.us-east-1.amazonaws.com/dir/file.txt");
  assert.deepEqual(r, {
    bucket: "my-bucket",
    key: "dir/file.txt",
    region: "us-east-1",
    s3Uri: "s3://my-bucket/dir/file.txt",
  });
});

test("reverse: path-style URL with region detection", () => {
  const r = reverseHttps("https://s3.ap-south-1.amazonaws.com/my-bucket/dir/file.txt");
  assert.equal(r.bucket, "my-bucket");
  assert.equal(r.region, "ap-south-1");
  assert.equal(r.s3Uri, "s3://my-bucket/dir/file.txt");
});

test("reverse: region-less endpoint defaults to us-east-1", () => {
  const r = reverseHttps("https://my-bucket.s3.amazonaws.com/key");
  assert.equal(r.region, "us-east-1");
});

test("reverse: non-S3 host rejected", () => {
  assert.throws(() => reverseHttps("https://example.com/key"), /S3 endpoint/);
});

test("round-trip: forward then reverse", () => {
  const url = s3UriToHttps("s3://my-bucket/dir/file.txt", { region: "us-west-2" });
  const r = reverseHttps(url);
  assert.equal(r.s3Uri, "s3://my-bucket/dir/file.txt");
  assert.equal(r.region, "us-west-2");
});
