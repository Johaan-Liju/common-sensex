// Server-sent event parsing and the API calls. No DOM use, so Node can run it.

/** Split a text buffer into complete events; return the unfinished rest. */
export function parseSSE(buffer) {
  const events = [];
  const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = blocks.pop();
  for (const block of blocks) {
    let name = "message";
    const data = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) name = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (!data.length) continue; // keepalive comment
    try {
      events.push({ name, payload: JSON.parse(data.join("\n")) });
    } catch {
      events.push({ name: "error", payload: { error: "The server sent data we could not read." } });
    }
  }
  return { events, rest };
}

export async function getJSON(url, init) {
  let res;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("Could not reach the server. Check your connection.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || body.detail || `The server answered with an error (${res.status}).`);
  return body;
}

export const postJSON = (url, body) =>
  getJSON(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** POST /api/analyze and call onEvent({name, payload}) for each event. Resolves when the stream ends. */
export async function streamAnalyze(base, body, onEvent, signal) {
  const res = await fetch(`${base}/api/analyze`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
  if (!res.ok || !res.body) {
    const b = await res.json().catch(() => ({}));
    throw new Error(b.error || `The server answered with an error (${res.status}).`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const { events, rest } = parseSSE(buf);
    buf = rest;
    events.forEach(onEvent);
  }
}
