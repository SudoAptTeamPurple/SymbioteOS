import assert from "node:assert/strict";
import { test } from "node:test";
import { complete, isPrivate } from "../src/address.js";

test("completes what a person types", () => {
  for (const [typed, address] of Object.entries({
    "100.101.102.103": "http://100.101.102.103:2283", " localhost ": "http://localhost:2283", "my-computer": "http://my-computer:2283",
    "my-computer:8080": "http://my-computer:8080", "photos.tail1234.ts.net": "http://photos.tail1234.ts.net:2283",
    "http://192.168.1.4:2283/photos": "http://192.168.1.4:2283", "https://photos.example.com/": "https://photos.example.com",
    "[fd7a:115c:a1e0::1]": "http://[fd7a:115c:a1e0::1]:2283", "http://100.64.0.1": "http://100.64.0.1",
  })) assert.equal(complete(typed), address, typed);
});

test("refuses addresses that would send the password in the open", () => {
  for (const typed of ["photos.example.com", "http://8.8.8.8:2283", "100.128.0.1", "100.63.255.255", "172.32.0.1", "11.0.0.1", "http://ts.net.example.com", "http://[2001:db8::1]"])
    assert.throws(() => complete(typed), /open internet/, typed);
  for (const typed of ["", "ftp://localhost", "file:///etc/passwd", "javascript://x", "http://me:pass@localhost"]) assert.throws(() => complete(typed), Error, typed);
});

test("knows the private ranges at their edges", () => {
  for (const host of ["10.0.0.0", "10.255.255.255", "172.16.0.0", "172.31.255.255", "192.168.255.255", "100.64.0.0", "100.127.255.255", "127.0.0.1", "[::1]", "fe80::1"]) assert.ok(isPrivate(host), host);
  for (const host of ["9.255.255.255", "172.15.255.255", "192.169.0.0", "100.128.0.0", "fec0::1", "local.example.org"]) assert.ok(!isPrivate(host), host);
});
