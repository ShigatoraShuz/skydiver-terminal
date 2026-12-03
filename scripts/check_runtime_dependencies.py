"""Return nonzero when the project's runtime requirements need installation."""
from importlib import import_module, metadata
from pathlib import Path
import subprocess
import sys

from pip._vendor.packaging.requirements import Requirement


def check():
    root = Path(__file__).resolve().parents[1]
    for line in (root / "backend/requirements.txt").read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        requirement = Requirement(line)
        if requirement.marker and not requirement.marker.evaluate():
            continue
        installed = metadata.version(requirement.name)
        if installed not in requirement.specifier:
            raise RuntimeError(f"{requirement.name} {installed} does not satisfy {requirement.specifier}")
    for module in ("fastapi", "pydantic", "uvicorn"):
        import_module(module)
    subprocess.run([sys.executable, "-m", "pip", "check"], check=True)


if __name__ == "__main__":
    try:
        check()
    except Exception as error:
        print(error, file=sys.stderr)
        sys.exit(1)
