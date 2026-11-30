"""Package a production dist/ for a GitHub release."""

import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile


root = Path(__file__).resolve().parents[1]
dist = root / "dist"
manifest = json.loads((dist / "manifest.json").read_text(encoding="utf-8"))
package = json.loads((root / "package.json").read_text(encoding="utf-8"))
if manifest["version"] != package["version"]:
    raise SystemExit("The extension manifest and package.json must use the same release version.")
if "<all_urls>" in manifest["host_permissions"] or "<all_urls>" not in manifest.get("optional_host_permissions", []):
    raise SystemExit("Run npm run build without test permissions before packaging.")

model_assets = {"encoder_graph.onnx", "inference_config.json", "model_manifest.json", "self_check.json"}
if {file.name for file in (dist / "models").iterdir()} != model_assets:
    raise SystemExit("The release must use the default model with weights downloaded on first use.")

out = root / "release"
out.mkdir(exist_ok=True)
target = out / "ai-text-detector-chrome.zip"
with NamedTemporaryFile(dir=out, suffix=".zip", delete=False) as handle:
    partial = Path(handle.name)
try:
    with ZipFile(partial, "w", ZIP_DEFLATED) as archive:
        for asset in sorted(dist.rglob("*")):
            if asset.is_file():
                archive.write(asset, asset.relative_to(root).as_posix())
    with ZipFile(partial) as archive:
        if archive.testzip() is not None:
            raise SystemExit("The ZIP did not pass validation.")
    partial.replace(target)
finally:
    partial.unlink(missing_ok=True)

print(f"v{manifest['version']} {target.relative_to(root)} ({target.stat().st_size / 1e6:.2f} MB)")
