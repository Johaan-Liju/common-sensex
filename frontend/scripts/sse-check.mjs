// Checks the server-sent event parser, including events split across network chunks.
import assert from "node:assert/strict";
import { parseSSE } from "../src/sse.js";

const stream = 'event: data\ndata: {"a":1}\n\n: keepalive\n\nevent: firewall\ndata: {"counts":{"passed":2}}\n\nevent: res';
let { events, rest } = parseSSE(stream);
assert.deepEqual(events.map((e) => e.name), ["data", "firewall"]);
assert.equal(events[1].payload.counts.passed, 2);
assert.equal(rest, "event: res");
({ events } = parseSSE(rest + 'ult\ndata: {"ok":true}\r\n\r\n'));
assert.deepEqual(events, [{ name: "result", payload: { ok: true } }]);
assert.equal(parseSSE("event: x\ndata: {bad\n\n").events[0].name, "error");
console.log("sse-check: ok");
