"""Dedicated paper deployment entry point. No web routes."""

from broker.operator import run
from broker.core import Refused
from broker.alpaca import Uncertain

if __name__ == "__main__":
    try:
        run("paper")
    except (Refused, Uncertain) as exc:
        raise SystemExit(str(exc))
    except Exception:
        raise SystemExit(
            "Private operation interrupted. Inspect the journal and reconcile before retrying."
        ) from None
