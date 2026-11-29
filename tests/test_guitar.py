"""ギター練習（web/guitar/）のテストを Node の標準テストで実行する。Node 22 未満・なしならスキップ。"""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


def _node_major():
    node = shutil.which("node")
    if not node:
        return 0
    out = subprocess.run([node, "--version"], capture_output=True, text=True).stdout
    m = re.match(r"v(\d+)", out.strip())
    return int(m.group(1)) if m else 0


@pytest.mark.skipif(_node_major() < 22, reason="Node.js 22 以上が必要")
def test_guitar_node_tests():
    files = sorted(str(f.relative_to(ROOT)) for f in (ROOT / "tests" / "guitar").glob("*.test.js"))
    assert files, "tests/guitar にテストがない"
    r = subprocess.run(
        ["node", "--test", *files],
        capture_output=True, text=True, cwd=ROOT,
    )
    assert r.returncode == 0, r.stdout[-4000:] + r.stderr[-2000:]
