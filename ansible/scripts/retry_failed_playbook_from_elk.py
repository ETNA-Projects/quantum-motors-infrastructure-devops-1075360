#!/usr/bin/env python3
from __future__ import annotations

import argparse
import base64
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Retry the latest failed Ansible playbook recorded in Elasticsearch."
    )
    parser.add_argument(
        "--elasticsearch-url",
        default=os.getenv("ELASTICSEARCH_URL", "http://172.16.248.235:30920"),
        help="Base Elasticsearch URL.",
    )
    parser.add_argument(
        "--index-pattern",
        default=os.getenv("ELASTICSEARCH_INDEX_PATTERN", "ansible-logs*"),
        help="Elasticsearch index pattern.",
    )
    parser.add_argument(
        "--inventory",
        default="inventory/hosts.ini",
        help="Inventory path used for retry.",
    )
    parser.add_argument(
        "--playbook-dir",
        default=".",
        help="Base directory where playbooks are located.",
    )
    parser.add_argument(
        "--ansible-config",
        default=os.getenv("ANSIBLE_CONFIG", ""),
        help="Optional ANSIBLE_CONFIG to force while retrying.",
    )
    parser.add_argument(
        "--vault-password-file",
        default=os.getenv("ANSIBLE_VAULT_PASSWORD_FILE", ""),
        help="Optional vault password file.",
    )
    parser.add_argument(
        "--username",
        default=os.getenv("ELASTICSEARCH_USERNAME", ""),
        help="Optional Elasticsearch basic auth username.",
    )
    parser.add_argument(
        "--password",
        default=os.getenv("ELASTICSEARCH_PASSWORD", ""),
        help="Optional Elasticsearch basic auth password.",
    )
    parser.add_argument(
        "--api-key",
        default=os.getenv("ELASTICSEARCH_API_KEY", ""),
        help="Optional Elasticsearch API key.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Only print what would be retried.",
    )
    return parser.parse_args()


def auth_headers(args: argparse.Namespace) -> dict[str, str]:
    headers = {"Content-Type": "application/json"}
    if args.api_key:
        headers["Authorization"] = f"ApiKey {args.api_key}"
    elif args.username:
        raw = f"{args.username}:{args.password}".encode("utf-8")
        headers["Authorization"] = "Basic " + base64.b64encode(raw).decode("ascii")
    return headers


def query_latest_failed_playbook(args: argparse.Namespace) -> dict[str, Any] | None:
    url = f"{args.elasticsearch_url.rstrip('/')}/{args.index_pattern}/_search"
    body = {
        "size": 1,
        "sort": [{"@timestamp": {"order": "desc"}}],
        "query": {
            "bool": {
                "must": [
                    {"term": {"event_type": "playbook_on_stats"}},
                    {"range": {"failures_total": {"gt": 0}}},
                ]
            }
        },
    }

    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers=auth_headers(args),
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=5.0) as response:
        payload = json.loads(response.read().decode("utf-8"))

    hits = payload.get("hits", {}).get("hits", [])
    if not hits:
        return None
    return hits[0].get("_source", {})


def resolve_playbook_path(playbook: str, playbook_dir: Path) -> Path | None:
    candidates = []
    if playbook:
        path = Path(playbook)
        candidates.append(path)
        candidates.append(playbook_dir / path)
        candidates.append(playbook_dir / path.name)

    for candidate in candidates:
        if candidate.exists() and candidate.is_file():
            return candidate.resolve()

    return None


def run_retry(args: argparse.Namespace, playbook_path: Path) -> int:
    command = ["ansible-playbook", "-i", args.inventory, str(playbook_path)]
    if args.vault_password_file:
        command.extend(["--vault-password-file", args.vault_password_file])

    env = os.environ.copy()
    if args.ansible_config:
        env["ANSIBLE_CONFIG"] = args.ansible_config

    print("Retry command:", " ".join(command))
    return subprocess.call(command, cwd=args.playbook_dir, env=env)


def main() -> int:
    args = parse_args()
    playbook_dir = Path(args.playbook_dir).resolve()

    try:
        source = query_latest_failed_playbook(args)
    except urllib.error.URLError as exc:
        print(f"Failed to query Elasticsearch: {exc}", file=sys.stderr)
        return 2

    if not source:
        print("No failed playbook execution found in Elasticsearch.")
        return 0

    playbook = source.get("playbook")
    failures_total = source.get("failures_total")
    timestamp = source.get("@timestamp")
    print(
        f"Latest failed playbook event: playbook={playbook}, failures_total={failures_total}, timestamp={timestamp}"
    )

    resolved = resolve_playbook_path(str(playbook or ""), playbook_dir)
    if not resolved:
        print(
            "Unable to resolve playbook path from Elasticsearch event. "
            f"Received playbook={playbook}",
            file=sys.stderr,
        )
        return 3

    if args.dry_run:
        print(f"Dry-run: would retry {resolved}")
        return 0

    return run_retry(args, resolved)


if __name__ == "__main__":
    sys.exit(main())
