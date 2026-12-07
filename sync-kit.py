"""Copy kit/kit.js into every piece, between the KIT markers, so each HTML stays self-contained."""
import pathlib
import re

root = pathlib.Path(__file__).parent
kit = (root / "kit" / "kit.js").read_text(encoding="utf-8")
block = f"<!-- KIT:START -->\n<script>\n{kit}</script>\n<!-- KIT:END -->"

for page in sorted(root.glob("*.html")):
    text = page.read_text(encoding="utf-8")
    new, n = re.subn(r"<!-- KIT:START -->.*?<!-- KIT:END -->", lambda _: block, text, flags=re.S)
    if n:
        page.write_text(new, encoding="utf-8", newline="\n")
        print("synced", page.name)
