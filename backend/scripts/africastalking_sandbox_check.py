"""Send one test SMS through the Africa's Talking SANDBOX. Nothing is delivered to a phone.

Run from backend/:  env -u PYTHONPATH uv run python scripts/africastalking_sandbox_check.py [number]
Reads AFRICASTALKING_USERNAME and AFRICASTALKING_API_KEY from backend/.env (only those lines)
and never prints the key. Refuses to run unless the username is `sandbox`. The message then
shows in the Africa's Talking simulator (https://simulator.africastalking.com) for that number.
"""

from __future__ import annotations

import sys
from pathlib import Path

from lending.notifications.infrastructure.africastalking import (
    AfricasTalkingError,
    AfricasTalkingSettings,
    AfricasTalkingSms,
)

DEFAULT_NUMBER = "+256700000001"


def at_env() -> dict[str, str]:
    values: dict[str, str] = {}
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text().splitlines():
        if line.startswith("AFRICASTALKING_") and "=" in line:
            name, value = line.split("=", 1)
            values[name] = value.strip()
    return values


def main() -> int:
    env = at_env()
    username = env.get("AFRICASTALKING_USERNAME", "")
    api_key = env.get("AFRICASTALKING_API_KEY", "")
    if not api_key:
        print("AFRICASTALKING_API_KEY is empty in backend/.env: paste the sandbox API key first.")
        return 2
    if username != "sandbox":
        print("Refusing: AFRICASTALKING_USERNAME must be 'sandbox' for this check.")
        return 2
    number = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_NUMBER
    sms = AfricasTalkingSms(AfricasTalkingSettings(username=username, api_key=api_key))
    try:
        sms.send(number, "LendWise sandbox test: your SMS channel works.")
    except AfricasTalkingError as error:
        print(f"Failed: {error}")
        return 1
    print(f"Accepted by the Africa's Talking sandbox for {number}. Check the simulator.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
