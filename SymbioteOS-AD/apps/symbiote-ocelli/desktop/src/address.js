// Which server addresses the app accepts, and how a typed address is completed.

const PRIVATE_V4 = [[10, 0, 0, 0, 8], [127, 0, 0, 0, 8], [172, 16, 0, 0, 12], [192, 168, 0, 0, 16], [169, 254, 0, 0, 16], [100, 64, 0, 0, 10]];

// Home network, this computer, or Tailscale (100.64.0.0/10, *.ts.net and plain machine names).
export function isPrivate(host) {
  host = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (host.includes(":")) return host === "::1" || /^f[cd]/.test(host) || /^fe[89ab]/.test(host);
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (v4) {
    const num = v4.slice(1).reduce((n, part) => n * 256 + Number(part), 0);
    return PRIVATE_V4.some(([a, b, c, d, bits]) => Math.floor(num / 2 ** (32 - bits)) === Math.floor((((a * 256 + b) * 256 + c) * 256 + d) / 2 ** (32 - bits)));
  }
  return !host.includes(".") || /\.(local|lan|internal|home\.arpa|ts\.net)$/.test(host);
}

// "100.101.1.2" -> "http://100.101.1.2:2283". Throws an Error whose message is shown to the person.
export function complete(typed) {
  let text = typed.trim();
  if (!text) throw new Error("Type the address of your photo server.");
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1].toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") throw new Error("The address has to start with http:// or https://.");
  let url;
  try {
    url = new URL(scheme ? text : `http://${text}`);
  } catch {
    throw new Error("That is not an address. It looks like 100.101.102.103 or my-computer.");
  }
  if (url.username || url.password) throw new Error("Leave the user name and password out of the address. You sign in on the next page.");
  // Without http:// or a port, it is the server itself, which listens on 2283.
  if (!scheme && !url.port) url.port = "2283";
  if (url.protocol === "http:" && !isPrivate(url.hostname)) {
    throw new Error("This address is on the open internet and has no encryption, so your password could be read on the way. Use the Tailscale address, or https://.");
  }
  return url.origin;
}
