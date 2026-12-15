$ErrorActionPreference = 'Stop'
$chainRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$testImage = 'python@sha256:5f0cc9bc924d72614831d2b1575de5d7c4114609a0d42ca60dfc2f0abca10dd6'
foreach ($script in @('scripts/export_abi.py', 'scripts/export_client_fixtures.py')) {
    & docker run --rm --network none --mount "type=bind,source=$chainRoot,target=/work" --workdir /work --env PYTHONPATH=/work/.cache/python-linux $testImage python $script
    if ($LASTEXITCODE -ne 0) { throw "Export failed: $script ($LASTEXITCODE)" }
}
