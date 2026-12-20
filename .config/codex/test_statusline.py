import json
import tomllib
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import statusline


class StatusLineTest(unittest.TestCase):
    def test_config_selects_advertised_footer(self):
        config = tomllib.loads(Path(__file__).with_name("config.toml").read_text())
        provider = config["tui"]["status_line_provider"]
        server = config["mcp_servers"][provider["server"]]
        self.assertEqual(Path(server["args"][-1]).expanduser(), Path(statusline.__file__))
        (tool,) = statusline.respond("tools/list", {})["tools"]
        self.assertEqual(tool["name"], provider["tool"])
        (entry,) = tool["_meta"]["openai/ui"]["entrypoints"]
        state = {"thread": {"model": {"display_name": "Test", "reasoning_level": "xhigh"}}}
        params = {
            "uri": entry["resourceUri"],
            "_meta": {"com.openai/codex-statusline-state": state},
        }
        (resource,) = statusline.respond("resources/read", params)["contents"]
        row = json.loads(resource["text"])
        self.assertEqual(row["props"]["wrap"], "wrap")
        self.assertIn("Effort: xhigh", resource["text"])

    def test_yolo_requires_both_settings(self):
        thread = {"approval": {"policy": "never"}, "permissions": {"type": "disabled"}}
        self.assertEqual(statusline.mode(thread), "YOLO")
        thread["permissions"] = {"type": "managed", "display_name": "Read Only"}
        self.assertEqual(statusline.mode(thread), "Read Only / never")
        thread["approval"]["policy"] = "on-request"
        self.assertEqual(statusline.mode(thread), "Read Only / on-request")

    @patch("statusline.time.time", return_value=0)
    def test_weekly_can_be_the_only_limit(self, _now):
        window = {"window_minutes": 10080, "used_percent": 0, "resets_at": 600000}
        limits = {"limit_id": "codex", "primary_limit": window, "secondary_limit": None}
        row = statusline.render({"account": {"rate_limits": [limits]}})
        text = json.dumps(row, ensure_ascii=False)
        self.assertIn(f"Weekly: 0% ↻ {datetime.fromtimestamp(600000):%a %H:%M}", text)
        self.assertNotIn("5h:", text)
        short = {"window_minutes": 300, "used_percent": 31, "resets_at": 3720}
        self.assertEqual(statusline.limit_text(short), "5h: 31% ↻ 1h02m")

    def test_cost_and_token_fallback(self):
        usage = {"total": {"total_input_tokens": 1300, "output_tokens": 50}}
        self.assertEqual(statusline.session_usage(usage), "1,350 tokens")
        usage["cost"] = {"total_cost_usd": 0}
        self.assertEqual(statusline.session_usage(usage), "Cost: $0.00")
