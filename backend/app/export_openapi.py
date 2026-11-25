"""Print the OpenAPI schema as JSON (used by the frontend's `npm run api:types`; no server needed)."""

import json
import sys

from app.main import app

if __name__ == "__main__":
    sys.stdout.write(json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n")
