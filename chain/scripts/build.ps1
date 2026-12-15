$ErrorActionPreference = 'Stop'
$chainRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$buildImage = 'solanafoundation/solana-verifiable-build@sha256:a1c0d5899ee0ffc81412428760662d9ba4643c2003ec3a92ab6f75a6e2e52a1b'
& docker run --rm --mount "type=bind,source=$chainRoot,target=/input" --mount 'type=volume,source=return-desk-sbf-cache-2-2-20,target=/cache' --entrypoint bash $buildImage /input/scripts/build.sh
if ($LASTEXITCODE -ne 0) { throw "SBF build failed ($LASTEXITCODE)" }
