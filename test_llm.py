import os

import openai

try:
    import httpx
except ImportError:  # openai 3.x depends on httpx2 instead
    import httpx2 as httpx

import llm

os.environ["NVIDIA_API_KEY"] = "fake"
os.environ["GROQ_API_KEY"] = "fake"
FAIL = openai.APIConnectionError(request=httpx.Request("POST", "http://test"))
M = [{"role": "user", "content": "hi"}]


def fake(nvidia, groq, calls=None):
    def _call(provider, model, messages, **kw):
        if calls is not None:
            calls.append(provider["name"])
        r = nvidia if provider["name"] == "nvidia" else groq
        if isinstance(r, Exception):
            raise r
        return r
    return _call


# fallback on NVIDIA error
llm._call = fake(FAIL, "from groq")
assert llm.chat(M) == "from groq"

# missing key -> provider skipped, never called
calls = []
del os.environ["NVIDIA_API_KEY"]
llm._call = fake("from nvidia", "from groq", calls)
assert llm.chat(M) == "from groq" and calls == ["groq"]
os.environ["NVIDIA_API_KEY"] = "fake"

# all fail -> RuntimeError; empty reply counts as failure
llm._call = fake(FAIL, FAIL)
try:
    llm.chat(M)
    raise SystemExit("expected RuntimeError")
except RuntimeError as e:
    assert "nvidia" in str(e) and "groq" in str(e)
llm._call = fake("", "  ")
try:
    llm.chat(M)
    raise SystemExit("expected RuntimeError")
except RuntimeError:
    pass

# think block stripped
llm._call = fake("<think>hmm\nmore</think>\n answer ", "x")
assert llm.chat(M) == "answer"

# chat_json with fences and preamble
llm._call = fake('Here you go:\n```json\n{"a": 1, "b": {"c": 2}}\n```', "x")
assert llm.chat_json(M) == {"a": 1, "b": {"c": 2}}
llm._call = fake("no json here", "x")
try:
    llm.chat_json(M)
    raise SystemExit("expected ValueError")
except ValueError as e:
    assert "no json here" in str(e)

# thinking per tier: NVIDIA only, caller's extra_body wins
seen = []
def rec(provider, model, messages, **kw):
    seen.append((provider["name"], kw))
    if provider["name"] == "nvidia" and "boom" in messages[0]["content"]:
        raise FAIL
    return "ok"
llm._call = rec
think = lambda b: {"extra_body": {"chat_template_kwargs": {"enable_thinking": b}}}
llm.chat(M, "small")
llm.chat(M, "large")
assert seen == [("nvidia", think(False)), ("nvidia", think(True))]
seen.clear()
llm.chat([{"role": "user", "content": "boom"}])
assert seen == [("nvidia", think(False)), ("groq", {})]
seen.clear()
llm.chat(M, extra_body={"x": 1})
assert seen == [("nvidia", {"extra_body": {"x": 1}})]

print("all tests passed")
