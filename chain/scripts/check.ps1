$ErrorActionPreference = 'Stop'
Push-Location (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
try {
    & ./scripts/build.ps1
    & ./scripts/test.ps1
    & npm run test:client
    if ($LASTEXITCODE -ne 0) { throw 'Client checks failed' }
    & npm run smoke:client
    if ($LASTEXITCODE -ne 0) { throw 'Independent SBF client smoke failed' }
} finally { Pop-Location }
