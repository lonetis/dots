"""ccstatusline-style footer based on Codex's create-statusline MCP sample."""

import json
import math
import os
import re
import subprocess
import sys
import time
from datetime import datetime
from functools import lru_cache
from pathlib import Path

URI = "ui://dots-statusline/footer"
TOOL = {
    "name": "statusline",
    "title": "Dots status line",
    "description": "Show the model, permissions, usage, limits and Git changes.",
    "inputSchema": {"type": "object", "properties": {}},
    "_meta": {"openai/ui": {"entrypoints": [{"type": "statusline", "resourceUri": URI}]}},
}


@lru_cache(maxsize=8)
def git_info(cwd, interval):
    """Cache per folder for five seconds. The dots workspace lives outside .git."""
    command = "yadm" if cwd == Path.home() / "projects/dots" else "git"

    def run(*args):
        result = subprocess.run(
            [command, "--no-optional-locks", "-c", "core.fsmonitor=false", *args],
            cwd=cwd,
            env={**os.environ, "LC_ALL": "C", "GIT_NO_LAZY_FETCH": "1"},
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=0.8,
            text=True,
            errors="replace",
        )
        return result.stdout.strip() if result.returncode == 0 else None

    branch = None
    try:
        branch = run("branch", "--show-current")
        if branch == "":  # Detached HEAD
            branch = run("rev-parse", "--short", "HEAD")
        if not branch:
            return None, None
        diff = ("diff", "--no-ext-diff", "--no-textconv", "--shortstat")
        stats = run(*diff, "HEAD", "--")
        if stats is None:  # Before the first commit, compare against the empty tree.
            if empty := run("hash-object", "-t", "tree", "--stdin"):
                stats = run(*diff, empty, "--")
    except (OSError, subprocess.TimeoutExpired):
        # A missing repository or a slow diff shouldn't hide the rest of the footer.
        return branch, None
    if not stats:
        return branch, None
    added = re.search(r"(\d+) insertion", stats)
    removed = re.search(r"(\d+) deletion", stats)
    if not added and not removed:
        return branch, None
    return branch, f"(+{added[1] if added else 0},-{removed[1] if removed else 0})"


def mode(thread):
    permissions = thread.get("permissions", {})
    approval = thread.get("approval", {})
    policy = approval.get("policy")
    if permissions.get("type") == "disabled" and policy == "never":
        return "YOLO"
    if policy == "on-request" and approval.get("reviewer") == "auto-review":
        policy = "auto-review"
    return " / ".join(filter(None, (permissions.get("display_name"), policy)))


def session_usage(usage):
    cost = usage.get("cost", {})
    if (usd := cost.get("total_cost_usd")) is not None:
        return f"Cost: ${usd:.2f}"
    if (credits := cost.get("total_credits")) is not None:
        return f"{credits:g} credits"
    if total := usage.get("total"):
        tokens = total["total_input_tokens"] + total["output_tokens"]
        return f"{tokens:,} tokens"


def limit_text(window):
    # A weekly-only account sends its week in the primary slot.
    duration = window.get("window_minutes")
    if duration == 7 * 24 * 60:
        label = "Weekly"
    elif duration:
        label = f"{duration}m" if duration % 60 else f"{duration // 60}h"
    else:
        label = "Usage"
    text = f"{label}: {window['used_percent']:.0f}%"
    reset = window.get("resets_at")
    now = time.time()
    if not reset or reset <= now:
        return text
    if duration and duration >= 24 * 60:
        when = datetime.fromtimestamp(reset).strftime("%a %H:%M")
    else:
        hours, minutes = divmod(math.ceil((reset - now) / 60), 60)
        when = f"{hours}h{minutes:02}m" if hours else f"{minutes}m"
    return f"{text} ↻ {when}"


def render(state):
    thread = state.get("thread", {})
    account = state.get("account", {})
    model = thread.get("model", {})
    usage = thread.get("usage", {})
    children = []

    def add(value, color, bold=False):
        if not value:
            return
        props = {"color": color}
        if bold:
            props["weight"] = "bold"
        parts = []
        if children:
            parts.append({"type": "text", "props": {"color": "#6c7086"}, "children": ["| "]})
        parts.append(value)
        children.append({"type": "text", "props": props, "children": parts})

    profile = state.get("config", {}).get("profile")
    add(profile or ("💼" if account.get("workspace") else "🏠"), "#74c7ec")
    add(model.get("display_name") or "Codex", "#b4befe", bold=True)
    if effort := model.get("reasoning_level"):
        add(f"Effort: {effort}", "#cba6f7")
    if tier := model.get("service_tier_display_name") or model.get("service_tier"):
        add(f"Tier: {tier}", "#f5c2e7", bold=True)
    if access := mode(thread):
        add(f"Mode: {access}", "#f38ba8")
    if (used := usage.get("context", {}).get("used_percentage")) is not None:
        add(f"Ctx: {used}%", "#fab387")
    add(session_usage(usage), "#94e2d5")
    for limits in account.get("rate_limits", []):
        if limits["limit_id"] != "codex":
            continue
        for key in ("primary_limit", "secondary_limit"):
            if window := limits.get(key):
                add(limit_text(window), "#a6e3a1")
    if directory := thread.get("workspace", {}).get("cwd"):
        cwd = Path(directory)
        home = Path.home()
        path = Path("~") / cwd.relative_to(home) if cwd.is_relative_to(home) else cwd
        add(str(path), "#89b4fa")
        branch, changes = git_info(cwd, int(time.monotonic() // 5))
        if branch:
            add(f"⎇ {branch}", "#eba0ac")
            add(changes, "#f9e2af")
    return {
        "type": "row",
        "props": {"gap": 1, "rowGap": 0, "wrap": "wrap"},
        "children": children,
    }


def respond(method, params):
    if method == "initialize":
        return {
            "protocolVersion": "2025-06-18",
            "capabilities": {"tools": {}, "resources": {}},
            "serverInfo": {"name": "dots-statusline", "version": "1.0"},
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [TOOL]}
    if method == "tools/call":
        if params.get("name") != TOOL["name"]:
            raise ValueError("Unknown tool name")
        return {"content": [{"type": "text", "text": f"The statusline resource is {URI}."}]}
    if method == "resources/list":
        return {"resources": [{"name": "footer", "uri": URI, "mimeType": "application/json"}]}
    if method == "resources/templates/list":
        return {"resourceTemplates": []}
    if method == "resources/read":
        if params.get("uri") != URI:
            raise ValueError("Unknown resource URI")
        state = params.get("_meta", {}).get("com.openai/codex-statusline-state", {})
        return {
            "contents": [
                {
                    "uri": URI,
                    "mimeType": "application/json",
                    "text": json.dumps(render(state), ensure_ascii=False),
                }
            ]
        }
    raise KeyError(method)


def main():
    for line in sys.stdin.buffer:
        reply = {"jsonrpc": "2.0", "id": None}
        try:
            request = json.loads(line)
            if not isinstance(request, dict) or not isinstance(request.get("method"), str):
                reply["error"] = {"code": -32600, "message": "Invalid request"}
            elif "id" not in request:
                continue
            else:
                reply["id"] = request["id"]
                reply["result"] = respond(request["method"], request.get("params", {}))
        except json.JSONDecodeError:
            reply["error"] = {"code": -32700, "message": "Parse error"}
        except KeyError:
            reply["error"] = {"code": -32601, "message": "Method not found"}
        except (TypeError, ValueError, AttributeError):
            reply["error"] = {"code": -32602, "message": "Invalid parameters"}
        print(json.dumps(reply), flush=True)


if __name__ == "__main__":
    main()
