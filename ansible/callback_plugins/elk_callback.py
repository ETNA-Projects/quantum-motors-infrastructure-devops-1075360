from __future__ import annotations

import base64
import datetime as dt
import json
import os
import ssl
import urllib.error
import urllib.request
import uuid
from typing import Any

from ansible.plugins.callback import CallbackBase


class CallbackModule(CallbackBase):
    CALLBACK_VERSION = 2.0
    CALLBACK_TYPE = "notification"
    CALLBACK_NAME = "elk_callback"

    def __init__(self) -> None:
        super().__init__()
        self._execution_id = str(uuid.uuid4())
        self._playbook_path: str | None = None
        self._warned_delivery = False

        self._enabled = os.getenv("ANSIBLE_ELK_ENABLED", "true").lower() in {
            "1",
            "true",
            "yes",
            "on",
        }
        self._endpoint = os.getenv(
            "ANSIBLE_ELK_ENDPOINT", "http://172.16.248.235:30920/ansible-logs/_doc"
        ).strip()
        self._timeout = float(os.getenv("ANSIBLE_ELK_TIMEOUT", "2.5"))
        self._verify_tls = os.getenv("ANSIBLE_ELK_VERIFY_TLS", "false").lower() in {
            "1",
            "true",
            "yes",
            "on",
        }

        self._api_key = os.getenv("ANSIBLE_ELK_API_KEY", "").strip()
        self._username = os.getenv("ANSIBLE_ELK_USERNAME", "").strip()
        self._password = os.getenv("ANSIBLE_ELK_PASSWORD", "").strip()

    def _utc_now(self) -> str:
        return dt.datetime.now(dt.timezone.utc).isoformat()

    def _role_name(self, task: Any) -> str | None:
        role = getattr(task, "_role", None)
        if role is None:
            return None
        get_name = getattr(role, "get_name", None)
        if callable(get_name):
            return get_name()
        return None

    def _task_data(self, task: Any) -> dict[str, Any]:
        if task is None:
            return {}
        return {
            "task": task.get_name(),
            "action": getattr(task, "action", None),
            "role": self._role_name(task),
            "path": task.get_path(),
        }

    def _result_data(self, result: Any) -> dict[str, Any]:
        data = result._result if getattr(result, "_result", None) else {}
        return {
            "changed": bool(data.get("changed", False)),
            "failed": bool(data.get("failed", False)),
            "unreachable": bool(data.get("unreachable", False)),
            "skipped": bool(data.get("skipped", False)),
            "rc": data.get("rc"),
            "msg": data.get("msg"),
            "stdout": data.get("stdout"),
            "stderr": data.get("stderr"),
            "raw": data,
        }

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["Authorization"] = f"ApiKey {self._api_key}"
        elif self._username:
            raw = f"{self._username}:{self._password}".encode("utf-8")
            headers["Authorization"] = "Basic " + base64.b64encode(raw).decode("ascii")
        return headers

    def _post(self, payload: dict[str, Any]) -> None:
        if not self._enabled or not self._endpoint:
            return

        request = urllib.request.Request(
            self._endpoint,
            data=json.dumps(payload, default=str).encode("utf-8"),
            headers=self._headers(),
            method="POST",
        )

        context = None
        if self._endpoint.startswith("https") and not self._verify_tls:
            context = ssl._create_unverified_context()

        try:
            urllib.request.urlopen(request, timeout=self._timeout, context=context)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            if not self._warned_delivery:
                self._display.warning(
                    "ELK callback: failed to deliver Ansible event to "
                    f"{self._endpoint}. Error: {exc}"
                )
                self._warned_delivery = True

    def _emit(self, event_type: str, details: dict[str, Any]) -> None:
        payload = {
            "@timestamp": self._utc_now(),
            "event_type": event_type,
            "execution_id": self._execution_id,
            "playbook": self._playbook_path,
            **details,
        }
        self._post(payload)

    def _emit_result(self, event_type: str, result: Any) -> None:
        task = getattr(result, "_task", None)
        host = None
        if getattr(result, "_host", None) is not None:
            host = result._host.get_name()

        payload = {
            "host": host,
            **self._task_data(task),
            **self._result_data(result),
        }
        self._emit(event_type, payload)

    def v2_playbook_on_start(self, playbook: Any) -> None:
        self._playbook_path = getattr(playbook, "_file_name", None)
        self._emit("playbook_on_start", {})

    def v2_playbook_on_play_start(self, play: Any) -> None:
        self._emit(
            "play_on_start",
            {
                "play": play.get_name(),
            },
        )

    def v2_playbook_on_task_start(self, task: Any, is_conditional: bool) -> None:
        self._emit(
            "task_on_start",
            {
                **self._task_data(task),
                "is_conditional": bool(is_conditional),
            },
        )

    def v2_runner_on_ok(self, result: Any) -> None:
        self._emit_result("runner_on_ok", result)

    def v2_runner_on_failed(self, result: Any, ignore_errors: bool = False) -> None:
        payload = self._result_data(result)
        payload["ignore_errors"] = bool(ignore_errors)
        self._emit(
            "runner_on_failed",
            {
                "host": result._host.get_name(),
                **self._task_data(result._task),
                **payload,
            },
        )

    def v2_runner_on_unreachable(self, result: Any) -> None:
        self._emit_result("runner_on_unreachable", result)

    def v2_runner_on_skipped(self, result: Any) -> None:
        self._emit_result("runner_on_skipped", result)

    def v2_playbook_on_stats(self, stats: Any) -> None:
        host_summary: dict[str, dict[str, int]] = {}
        failures_total = 0
        for host in sorted(stats.processed.keys()):
            summary = stats.summarize(host)
            host_summary[host] = summary
            failures_total += int(summary.get("failures", 0))
            failures_total += int(summary.get("unreachable", 0))

        self._emit(
            "playbook_on_stats",
            {
                "host_summary": host_summary,
                "failures_total": failures_total,
                "failed_hosts_count": sum(
                    1
                    for summary in host_summary.values()
                    if int(summary.get("failures", 0)) > 0
                    or int(summary.get("unreachable", 0)) > 0
                ),
            },
        )
