import os
import shutil
from pathlib import Path


def on_post_build(config) -> None:
    """Put the built demo PAGES_DEMO names in the site, as `gh-deploy --clean` drops all else."""
    demo = os.environ.get("PAGES_DEMO")
    if demo:
        shutil.copytree(demo, Path(config["site_dir"]) / "demo", dirs_exist_ok=True)
