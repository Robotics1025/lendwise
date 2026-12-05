"""Check ioTec sandbox credentials end to end. Moves only ioTec TEST money (ITX).

Run from backend/:  env -u PYTHONPATH uv run python scripts/iotec_sandbox_check.py
Reads IOTEC_CLIENT_ID, IOTEC_CLIENT_SECRET and IOTEC_WALLET_ID from backend/.env (only those
lines) and never prints them. Refuses to run unless IOTEC_MODE is sandbox.
"""

from __future__ import annotations

import sys
import time
import uuid
from pathlib import Path

from lending.servicing.infrastructure.iotec import IotecError, IotecMobileMoney, IotecSettings
from lending.shared.domain.money import Money


def iotec_env() -> dict[str, str]:
    values: dict[str, str] = {}
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text().splitlines():
        if line.startswith("IOTEC_") and "=" in line:
            name, value = line.split("=", 1)
            values[name] = value.strip()
    return values


def main() -> int:
    env = iotec_env()
    missing = [
        n for n in ("IOTEC_CLIENT_ID", "IOTEC_CLIENT_SECRET", "IOTEC_WALLET_ID") if not env.get(n)
    ]
    if missing:
        print("missing in backend/.env:", ", ".join(missing))
        return 2
    if env.get("IOTEC_MODE", "sandbox") != "sandbox":
        print("refusing: IOTEC_MODE is not sandbox")
        return 2
    money = IotecMobileMoney(
        IotecSettings(
            env["IOTEC_CLIENT_ID"], env["IOTEC_CLIENT_SECRET"], env["IOTEC_WALLET_ID"], sandbox=True
        )
    )
    try:
        currency, balance = money.wallet_balance()
        print(f"sign-in OK; wallet balance {currency} {balance:,}")
        if currency != "ITX":
            print("refusing: wallet is not a test (ITX) wallet")
            return 2
        for kind in ("payout", "collection"):
            reference = str(uuid.uuid4())
            call = money.send if kind == "payout" else money.collect
            answer = call(reference, "+256700000000", Money.of(1000, "UGX"))
            print(f"{kind}: sent, provider says {answer.value}")
            for _ in range(10):
                time.sleep(2)
                status = money.status(reference, "payout" if kind == "payout" else "repayment")
                print(f"{kind}: status {None if status is None else status.value}")
                if status is not None and status.value in ("succeeded", "failed"):
                    break
        print("balance after:", money.wallet_balance())
    except IotecError as error:
        print("ioTec check failed:", error)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
