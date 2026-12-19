#!/usr/bin/env python3
"""Keep the CF-I18 diagnostic entry point on the execution host's Linux launcher."""
from pathlib import Path
import runpy

launcher = Path(__file__).resolve().parents[2] / "apps/execution-host/src/creative-flow-finch-linux.py"
if __name__ == "__main__":
    runpy.run_path(launcher, run_name="__main__")
