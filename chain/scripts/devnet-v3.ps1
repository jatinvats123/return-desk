param([switch]$Rebuild)
$ErrorActionPreference = 'Stop'
$chainDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$artifact = Join-Path $chainDir 'target/deploy/devnet_v3.so'
$expected = 'cea863582db3b4415d27fcd78a5e4dcd82107b685914ffaff91bc2087f600808'
$lock = (Resolve-Path (Join-Path $chainDir '../integration/devnet_v3.lock')).Path
if ((Get-FileHash -LiteralPath $lock).Hash -ne 'bb20afc6a3105ffcc2c7ead9ccc25148b661aaf4c36de149d37b14be598ba80f') {
    throw 'The v3 trial lock does not match the public evidence.'
}
if (-not $Rebuild) {
    if ((Get-FileHash -LiteralPath $artifact).Hash -ne $expected) { throw 'The archived v3 ELF does not match the recorded deployment.' }
    Write-Output "Recorded v3 ELF verified ($expected). This check does not rebuild or query the deployed program."
    exit
}
$image = 'solanafoundation/solana-verifiable-build@sha256:a1c0d5899ee0ffc81412428760662d9ba4643c2003ec3a92ab6f75a6e2e52a1b'
$output = Join-Path $chainDir 'target/reproduced-v3'
New-Item -ItemType Directory -Force -Path $output | Out-Null
if (Test-Path -LiteralPath (Join-Path $output 'devnet_v3.so')) { throw 'Archive the previous reproduced ELF before rebuilding.' }
docker run --rm --platform linux/amd64 --mount "type=bind,source=$chainDir,target=/input,readonly" --mount "type=bind,source=$lock,target=/v3.lock,readonly" --mount "type=bind,source=$output,target=/output" --entrypoint bash $image /input/scripts/devnet-v3.sh
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
