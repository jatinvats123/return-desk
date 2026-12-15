param([switch]$Install)
$ErrorActionPreference = 'Stop'
$chainRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$testImage = 'python@sha256:5f0cc9bc924d72614831d2b1575de5d7c4114609a0d42ca60dfc2f0abca10dd6'
if ($Install) {
    & docker run --rm --mount "type=bind,source=$chainRoot,target=/work" --workdir /work $testImage python -m pip install --disable-pip-version-check --root-user-action ignore --cache-dir .cache/pip-linux --target .cache/python-linux -r requirements-test.txt
    if ($LASTEXITCODE -ne 0) { throw "Test dependency installation failed ($LASTEXITCODE)" }
}
& docker run --rm --network none --mount "type=bind,source=$chainRoot,target=/work" --workdir /work --env PYTHONPATH=/work/.cache/python-linux $testImage python -m unittest discover -s tests -v
if ($LASTEXITCODE -ne 0) { throw "Runtime tests failed ($LASTEXITCODE)" }
