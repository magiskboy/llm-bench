"""OpenAI-compatible chat completions using the configured LLM endpoint."""

from __future__ import annotations

from typing import Any

from openai import OpenAI

from lmbench.adapters.base import LLMEndpoint


def chat_completion_text(
    ep: LLMEndpoint,
    *,
    user_message: str,
    params: dict[str, Any],
) -> str:
    """Single user message (optional system prompt from params)."""
    client = OpenAI(
        base_url=ep.base_url.rstrip("/"),
        api_key=ep.api_key if ep.api_key else "unused",
        timeout=float(ep.timeout_seconds),
        default_headers=ep.extra_headers or None,
    )
    temperature = float(params.get("temperature", 0.0))
    max_tokens = int(params.get("max_tokens", 512))
    system_prompt = params.get("system_prompt")
    messages: list[dict[str, str]] = []
    if isinstance(system_prompt, str) and system_prompt.strip():
        messages.append({"role": "system", "content": system_prompt.strip()})
    messages.append({"role": "user", "content": user_message})

    r = client.chat.completions.create(
        model=ep.model,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
    )
    choice = r.choices[0].message
    return (choice.content or "").strip()
