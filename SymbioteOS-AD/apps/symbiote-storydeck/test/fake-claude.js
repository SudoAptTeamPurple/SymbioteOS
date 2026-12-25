// Stands in for Claude on this computer. What it answers depends on the last word typed. No real key, nothing leaves.
import { createServer } from "node:http";
export const GOOD = "sk-ant-test-0123456789abcdef";
export async function fake(t) {
  const asked = [], seen = { models: 0 };
  const server = createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const no = (status, type, message, more = {}) => { res.writeHead(status, { "content-type": "application/json", "x-should-retry": "false", ...more }); res.end(JSON.stringify({ type: "error", error: { type, message } })); };
    if (req.headers.authorization !== `Bearer ${GOOD}` && req.headers["x-api-key"] !== GOOD) return no(401, "authentication_error", "invalid x-api-key");
    if (req.method === "GET") { seen.models++; res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ type: "model", id: req.url.split("/").pop() })); }
    const q = JSON.parse(body); asked.push({ url: req.url, headers: req.headers, q });
    const last = q.messages.at(-1).content.at(-1).text, word = last.split(" ").at(-1);
    if (word === "broke") return no(402, "billing_error", "no credit");
    if (word === "limit") return no(429, "rate_limit_error", "slow down");
    if (word === "busy") return no(529, "overloaded_error", "Overloaded");
    if (word === "odd") return no(400, "invalid_request_error", "messages: too odd");
    res.writeHead(200, { "content-type": "text/event-stream" });
    const ev = (type, more) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    ev("message_start", { message: { id: `msg_${asked.length}`, type: "message", role: "assistant", model: q.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    if (word === "refuse") { ev("message_delta", { delta: { stop_reason: "refusal", stop_sequence: null }, usage: { output_tokens: 0 } }); ev("message_stop", {}); return res.end(); }
    ev("content_block_start", { index: 0, content_block: { type: "thinking", thinking: "", signature: "" } });
    ev("content_block_delta", { index: 0, delta: { type: "signature_delta", signature: `sig-${asked.length}` } });
    ev("content_block_stop", { index: 0 });
    if (word === "quiet") { await wait(5000); return res.end(); }
    ev("content_block_start", { index: 1, content_block: { type: "text", text: "" } });
    const text = word === "slow" ? "word ".repeat(400) : `Answer ${asked.length}: the ferry is **late**.\n\n- The host lies <b>twice</b>\n- The widow knows\n\nWho rang the bell?`;
    for (let i = 0; i < text.length; i += 7) {
      if (res.destroyed) return undefined;
      ev("content_block_delta", { index: 1, delta: { type: "text_delta", text: text.slice(i, i + 7) } });
      await wait(word === "slow" ? 30 : 3);
      if (word === "cut" && i > 40) return res.destroy();
    }
    ev("content_block_stop", { index: 1 });
    ev("message_delta", { delta: { stop_reason: word === "long" ? "max_tokens" : "end_turn", stop_sequence: null }, usage: { output_tokens: 9 } });
    ev("message_stop", {});
    return res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { base: `http://127.0.0.1:${server.address().port}`, asked, seen };
}
