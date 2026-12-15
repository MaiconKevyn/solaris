"""Inspect notebook inputs without importing notebook or project code."""
import ast
import importlib.metadata as metadata
import json
import re
import sys
from pathlib import Path

# Only infer known distributions. An import may instead be a private module.
PACKAGES = {name: name for name in """
numpy scipy pandas polars matplotlib seaborn plotly bokeh altair statsmodels
duckdb sqlalchemy requests httpx sympy pytz xarray openpyxl pyarrow
tqdm jinja2 joblib shapely geopandas folium xgboost lightgbm ipywidgets
networkx tabulate psutil rich pydantic nltk lxml missingno
xlsxwriter rapidfuzz statsforecast prophet pydeck plotnine mizani
pymongo torch transformers datasets numba optuna fsspec s3fs regex pendulum
wordcloud pyproj rasterio graphviz
""".split()}
PACKAGES.update(yaml="PyYAML", sklearn="scikit-learn", PIL="Pillow",
                dotenv="python-dotenv", cv2="opencv-python", bs4="beautifulsoup4",
                IPython="ipython", skimage="scikit-image", dateutil="python-dateutil")


def infer(cells, directories):
    imports = set()
    attributes = set()
    for source in cells:
        if source.lstrip().startswith("%%"):
            continue
        try:
            tree = ast.parse(re.sub(r"(?m)^[ \t]*[!%].*$", "", source))
        except SyntaxError:
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports.update(item.name.split(".")[0] for item in node.names)
            elif isinstance(node, ast.ImportFrom) and not node.level and node.module:
                imports.add(node.module.split(".")[0])
            elif isinstance(node, ast.Attribute):
                attributes.add(node.attr)
    result = set()
    for name in imports:
        if name not in PACKAGES or name in sys.stdlib_module_names:
            continue
        if any((folder / name).is_dir() or (folder / (name + ".py")).is_file()
               for folder in directories):
            continue
        result.add(PACKAGES[name])
    if "pandas" in result:
        if "style" in attributes:
            result.add("Jinja2")
        if attributes & {"read_parquet", "to_parquet"}:
            result.add("pyarrow")
        if attributes & {"read_excel", "to_excel"}:
            result.add("openpyxl")
    return sorted(result)


def plan(request):
    import tomllib
    cwd, root = Path(request["cwd"]), Path(request["root"])
    dependencies = []
    for folder in dict.fromkeys([cwd, root]):
        for name in ("pyproject.toml", "requirements.txt"):
            file = folder / name
            if file.is_symlink() or not file.is_file():
                continue
            if file.stat().st_size > 1024 * 1024:
                raise ValueError(name)
            text = file.read_text(encoding="utf-8-sig")
            if name == "pyproject.toml":
                deps = tomllib.loads(text).get("project", {}).get("dependencies", [])
                if not isinstance(deps, list):
                    raise ValueError(name)
            else:
                deps = [line.partition("#")[0].strip() for line in text.splitlines()]
            for spec in deps:
                if not spec:
                    continue
                # Never pass flags, URLs, editable installs or paths to a package manager.
                if not isinstance(spec, str) or not re.fullmatch(
                        r"""[a-zA-Z0-9][a-zA-Z0-9_.,+~!*=<>; '"()\[\]-]*""", spec):
                    raise ValueError(name)
                dependencies.append(spec)
    known = {re.split(r"[^a-zA-Z0-9._-]", spec)[0].lower() for spec in dependencies}
    inferred = [name for name in infer(request["cells"], [cwd, root, root / "src"])
                if name.lower() not in known]
    return dict(declared=sorted(set(dependencies)), inferred=inferred)


def satisfied(specs):
    try:
        from packaging.requirements import Requirement
    except ImportError:
        from pip._vendor.packaging.requirements import Requirement
    for raw in specs:
        spec = Requirement(raw)
        if spec.marker and not spec.marker.evaluate():
            continue
        try:
            package = metadata.distribution(spec.name)
        except metadata.PackageNotFoundError:
            return False
        if not spec.specifier.contains(package.version, prereleases=True):
            return False
        for extra in spec.extras:
            for dep in map(Requirement, package.requires or []):
                if dep.marker and dep.marker.evaluate({"extra": extra}):
                    try:
                        if not dep.specifier.contains(metadata.version(dep.name)):
                            return False
                    except metadata.PackageNotFoundError:
                        return False
    return True


request = json.load(sys.stdin)
if "cells" in request:
    try:
        print(json.dumps(plan(request)))
    except (ValueError, TypeError, AttributeError) as error:
        print(json.dumps({"invalid": str(error)[:120]}))
else:
    print(json.dumps(satisfied(request["specs"])))
