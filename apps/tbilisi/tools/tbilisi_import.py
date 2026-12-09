"""Entry point: ``uv run --project apps/tbilisi/tools python -X utf8 apps/tbilisi/tools/tbilisi_import.py prepare``."""

import sys

from tbimport.cli import main

if __name__ == "__main__":
    sys.exit(main())
