[CmdletBinding()]
param(
    [switch]$RunRateLimitProbe
)

$ErrorActionPreference = 'Stop'

function Set-HiddenSecretEnvironmentVariable {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Prompt
    )

    $secureValue = Read-Host -Prompt $Prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
    $plainValue = $null
    try {
        $plainValue = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        [Environment]::SetEnvironmentVariable($Name, $plainValue, 'Process')
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $secureValue.Dispose()
        $plainValue = $null
    }
}

$temporaryEnvironmentNames = @(
    'STAGE9_AGENCY_A_PASSWORD',
    'STAGE9_AGENCY_B_PASSWORD',
    'STAGE9_STUDENT_A_PASSWORD',
    'STAGE9_STUDENT_B_PASSWORD',
    'STAGE9_ADMIN_EMAIL',
    'STAGE9_ADMIN_PASSWORD',
    'STAGE9_RUN_RATE_LIMIT_PROBE'
)
$backendDirectory = $PSScriptRoot | Split-Path -Parent
$originalLocation = Get-Location
$nodeExitCode = 1

try {
    foreach ($name in $temporaryEnvironmentNames) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }

    if (-not $env:DATABASE_URL) {
        throw 'Process DATABASE_URL is missing. Use the previously verified local test-database PowerShell environment; this wrapper does not load .env files.'
    }

    Set-HiddenSecretEnvironmentVariable 'STAGE9_AGENCY_A_PASSWORD' 'Approved test agency password'
    Set-HiddenSecretEnvironmentVariable 'STAGE9_AGENCY_B_PASSWORD' 'Pending test agency password'
    Set-HiddenSecretEnvironmentVariable 'STAGE9_STUDENT_A_PASSWORD' 'Student A test password'
    Set-HiddenSecretEnvironmentVariable 'STAGE9_STUDENT_B_PASSWORD' 'Student B test password'
    Set-HiddenSecretEnvironmentVariable 'STAGE9_ADMIN_EMAIL' 'Existing administrator email'
    Set-HiddenSecretEnvironmentVariable 'STAGE9_ADMIN_PASSWORD' 'Existing administrator password'

    if ($RunRateLimitProbe) {
        [Environment]::SetEnvironmentVariable('STAGE9_RUN_RATE_LIMIT_PROBE', '1', 'Process')
    }

    Set-Location $backendDirectory
    & node '.\scripts\stage9-agency-verification.mjs'
    $nodeExitCode = $LASTEXITCODE
    Write-Output ('Stage 9.8 verifier exit code: ' + $nodeExitCode)
}
catch {
    Write-Error 'The Stage 9.8 verifier could not start safely. Credential values were not displayed.'
}
finally {
    foreach ($name in $temporaryEnvironmentNames) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    Set-Location $originalLocation
}
