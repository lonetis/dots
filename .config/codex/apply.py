"""Merge the tracked defaults through Codex, leaving machine-local settings alone."""

import json
import subprocess
import tomllib
from pathlib import Path


def request(server, request_id, method, params):
    message = {"id": request_id, "method": method, "params": params}
    print(json.dumps(message), file=server.stdin, flush=True)
    for line in server.stdout:
        response = json.loads(line)
        if response.get("id") != request_id:
            continue
        if "error" in response:
            raise SystemExit(f"{method} failed: {response['error']['message']}")
        return response["result"]
    raise SystemExit(f"Codex exited before answering {method}")


def main():
    with Path(__file__).with_name("config.toml").open("rb") as source:
        defaults = tomllib.load(source)
    # Codex passes arguments directly to Python without shell expansion.
    args = defaults["mcp_servers"]["dots-statusline"]["args"]
    args[-1] = str(Path(args[-1]).expanduser())
    edits = [
        {"keyPath": key, "value": value, "mergeStrategy": "upsert"}
        for key, value in defaults.items()
    ]
    with subprocess.Popen(
        ["codex", "app-server", "--stdio"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    ) as server:
        request(server, 0, "initialize", {"clientInfo": {"name": "dots", "version": "1"}})
        print('{"method":"initialized"}', file=server.stdin, flush=True)
        result = request(server, 1, "config/batchWrite", {"edits": edits})
        if result["status"] != "ok":
            raise SystemExit(result["overriddenMetadata"]["message"])


if __name__ == "__main__":
    main()
