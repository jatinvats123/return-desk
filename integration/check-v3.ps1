$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../chain')
$img='solanafoundation/solana-verifiable-build@sha256:a1c0d5899ee0ffc81412428760662d9ba4643c2003ec3a92ab6f75a6e2e52a1b'
$mount="type=bind,source=$((Get-Location).Path),target=/work"
$script=(Resolve-Path ../integration/test_v3.py).Path
docker run --rm --mount "$mount,readonly" --mount "type=bind,source=$script,target=/tmp/test_v3.py,readonly" --workdir /work python@sha256:5f0cc9bc924d72614831d2b1575de5d7c4114609a0d42ca60dfc2f0abca10dd6 sh -c 'pip -q install --target /tmp/v3 solders==0.29.0 && PYTHONPATH=/tmp/v3 python -B /tmp/test_v3.py' 2>&1
exit $LASTEXITCODE
