"""
Builds every era model at one quality, as JSON meshes for scripts/models/pack.mjs. Run through freecadcmd:

  PK_DIR=scripts/models/freecad PK_OUT=/tmp/x PK_QUALITY=hi PK_ERAS=undrd,ledger \
    freecadcmd -c "exec(open('scripts/models/freecad/build_all.py').read())"
"""
import importlib
import os
import sys

here = os.environ["PK_DIR"]
out = os.environ["PK_OUT"]
quality = os.environ.get("PK_QUALITY", "hi")
eras = [e for e in os.environ.get("PK_ERAS", "").split(",") if e]
sys.dont_write_bytecode = True
if here not in sys.path:
    sys.path.insert(0, here)

import lib  # noqa: E402

lib.QUALITY = quality
os.makedirs(out, exist_ok=True)
for era in eras:
    mod = importlib.import_module("era_" + era.replace("-", "_"))
    importlib.reload(mod)
    model = mod.build()
    model.write(os.path.join(out, f"{era}.{quality}.json"))
    print(f"built {era} ({quality})", flush=True)
