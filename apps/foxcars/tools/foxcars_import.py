"""Entry point: ``uv run --project apps/foxcars/tools python -X utf8 apps/foxcars/tools/foxcars_import.py all``."""

import sys

from fcimport.cli import main

if __name__ == "__main__":
    sys.exit(main())
