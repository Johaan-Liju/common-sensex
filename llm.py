"""Free-LLM client: NVIDIA first, Groq as fallback. Agents call chat() / chat_json()."""
import json
import logging
import os
import re
import sys

import openai

log = logging.getLogger("llm")

PROVIDERS = [
    {
        "name": "nvidia",
        "base_url": "https://integrate.api.nvidia.com/v1",
        "key_env": "NVIDIA_API_KEY",
        "models": {
            "small": "nvidia/nemotron-3.5-lightning-30b-a3b",  # verified: https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b
            "large": "nvidia/nemotron-3.5-super-vl-120b-a12b",  # verified: NVIDIA's sample code on build.nvidia.com
        },
        "thinking": {"small": False, "large": True},  # sent as chat_template_kwargs.enable_thinking; Groq has no such field
    },
    {
        "name": "groq",
        "base_url": "https://api.groq.com/openai/v1",
        "key_env": "GROQ_API_KEY",
        "models": {
            "small": "openai/gpt-oss-20b",  # verified: https://console.groq.com/docs/models
            "large": "openai/gpt-oss-120b",  # verified: https://console.groq.com/docs/models
        },
    },
]


def _call(provider, model, messages, **kwargs) -> str:
    client = openai.OpenAI(
        base_url=provider["base_url"],
        api_key=os.environ[provider["key_env"]],
        timeout=60,
        max_retries=0,
    )
    resp = client.chat.completions.create(model=model, messages=messages, **kwargs)
    return resp.choices[0].message.content or ""


def _opts(p, tier, kwargs) -> dict:
    """Per-provider request options; a caller-supplied extra_body wins."""
    if "thinking" in p and "extra_body" not in kwargs:
        kwargs = {**kwargs, "extra_body": {"chat_template_kwargs": {"enable_thinking": p["thinking"][tier]}}}
    return kwargs


def chat(messages, tier="small", **kwargs) -> str:
    errors = []
    for p in PROVIDERS:
        if not os.environ.get(p["key_env"]):
            errors.append(f"{p['name']}: {p['key_env']} not set")
            continue
        model = p["models"][tier]
        try:
            text = _call(p, model, messages, **_opts(p, tier, kwargs))
            text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S).strip()
            if not text:
                raise ValueError("empty reply")
        except (openai.APIError, ValueError) as e:
            log.warning("%s (%s) failed: %s", p["name"], model, e)
            errors.append(f"{p['name']}: {e}")
            continue
        log.info("served by %s (%s)", p["name"], model)
        return text
    keys = ", ".join(p["key_env"] for p in PROVIDERS)
    raise RuntimeError("All LLM providers failed (set at least one of: %s). %s" % (keys, "; ".join(errors)))


def chat_json(messages, tier="small", **kwargs) -> dict:
    raw = chat(messages, tier, **kwargs)
    text = re.sub(r"```(?:json)?", "", raw)
    i, j = text.find("{"), text.rfind("}")
    try:
        return json.loads(text[i : j + 1])
    except ValueError as e:
        raise ValueError(f"Could not parse JSON from reply: {raw!r}") from e


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    active = [p for p in PROVIDERS if os.environ.get(p["key_env"])]
    if not active:
        print("No API keys set. Set at least one of: " + ", ".join(p["key_env"] for p in PROVIDERS))
        sys.exit(1)
    for p in active:
        for tier in ("small", "large"):
            model = p["models"][tier]
            try:
                out = _call(p, model, [{"role": "user", "content": "Reply with only the word ok."}], **_opts(p, tier, {}))
            except openai.APIError as e:
                out = f"ERROR: {e}"
            print(f"{p['name']} | {tier} | {model} | {out.strip()}")
