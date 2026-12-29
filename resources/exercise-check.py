"""Checks submission.py. Run it with: python check.py"""

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
CHECKS = HERE / "checks"

try:
    import numpy  # noqa: F401
except ImportError:
    sys.exit("These checks need NumPy. Install it with: python -m pip install numpy")

sys.dont_write_bytecode = True
sys.path.insert(0, str(CHECKS))
import practice_check  # noqa: E402

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")

meta = json.loads((CHECKS / "meta.json").read_text(encoding="utf-8"))
fixtures = CHECKS / "fixtures.json"
data = json.loads(fixtures.read_text(encoding="utf-8")) if fixtures.exists() else {}
source = (HERE / "submission.py").read_text(encoding="utf-8")
report = practice_check.evaluate(source, str(CHECKS / "tests.py"), data, None, meta.get("time_limit_s"))

for item in report["results"]:
    print(f"{'ok  ' if item['status'] == 'pass' else 'FAIL'}  {item['name']}")
    if item["status"] != "pass":
        print(f"      {item['message']}")
        if item["expected"] is not None:
            print(f"      expected: {item['expected']}")
            print(f"      actual:   {item['actual']}")
if report["stdout"].strip():
    print(f"\nYour output:\n{report['stdout']}")

summary = report["summary"]
result = {"ok": summary["ok"], "passed": summary["passed"], "total": summary["total"], "at": datetime.now(timezone.utc).isoformat()}
(HERE / "result.json").write_text(json.dumps(result), encoding="utf-8")
print(f"\n{summary['passed']} of {summary['total']} checks passed.")
if summary["ok"]:
    print("Done. Cobalt will pick this up.")
sys.exit(0 if summary["ok"] else 1)
