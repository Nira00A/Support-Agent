"""Runs tests.py against submission.py and saves the result for Cobalt."""
import json
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
try:
    done = subprocess.run([sys.executable, "tests.py"], cwd=here, capture_output=True, text=True, timeout=30)
    ok, output = done.returncode == 0, (done.stdout + done.stderr).strip()
except subprocess.TimeoutExpired:
    ok, output = False, "Stopped after 30 seconds. Look for a loop that never ends."
with open(os.path.join(here, "result.json"), "w", encoding="utf-8") as file:
    json.dump({"ok": ok}, file)
if output:
    print(output)
print("Passed. Cobalt will notice." if ok else "Not passing yet.")
sys.exit(0 if ok else 1)
