[CmdletBinding()]
param(
    [ValidateSet('diagnose', 'reset')]
    [string]$Mode = 'diagnose',

    [string]$AgencyId = ''
)

$ErrorActionPreference = 'Stop'
$allowedAgencyIds = @(
    'cmxr3o4zm0007mjfw8whp9b7m',
    'cmxr3o4zy000amjfwrv41ays3'
)

if (-not $env:DATABASE_URL) {
    throw 'Process DATABASE_URL is missing. Use the previously verified local test-database PowerShell environment; this tool does not load .env files.'
}
if ($Mode -eq 'reset' -and $AgencyId -notin $allowedAgencyIds) {
    throw 'Reset mode requires one exact allowlisted test agency ID.'
}
if ($Mode -eq 'diagnose' -and $AgencyId) {
    throw 'Do not supply AgencyId in read-only diagnose mode.'
}

function Read-HiddenPlainText {
    param(
        [Parameter(Mandatory = $true)][string]$Prompt
    )

    $secureValue = Read-Host -Prompt $Prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
    try {
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $secureValue.Dispose()
    }
}

$secretNames = @(
    'STAGE9_AGENCY_A_PASSWORD',
    'STAGE9_AGENCY_B_PASSWORD',
    'STAGE9_STUDENT_A_PASSWORD',
    'STAGE9_STUDENT_B_PASSWORD',
    'STAGE9_NEW_AGENCY_PASSWORD',
    'STAGE9_MODE',
    'STAGE9_RESET_AGENCY_ID'
)
$backendDirectory = $PSScriptRoot | Split-Path -Parent
$originalLocation = Get-Location
$nodeExitCode = 1

try {
    [Environment]::SetEnvironmentVariable('STAGE9_MODE', $Mode, 'Process')
    if ($Mode -eq 'diagnose') {
        $value = Read-HiddenPlainText 'Approved agency existing password (press Enter if unavailable)'
        [Environment]::SetEnvironmentVariable('STAGE9_AGENCY_A_PASSWORD', $value, 'Process')
        $value = $null

        $value = Read-HiddenPlainText 'Pending agency existing password (press Enter if unavailable)'
        [Environment]::SetEnvironmentVariable('STAGE9_AGENCY_B_PASSWORD', $value, 'Process')
        $value = $null

        $value = Read-HiddenPlainText 'Student A existing password (press Enter if unavailable)'
        [Environment]::SetEnvironmentVariable('STAGE9_STUDENT_A_PASSWORD', $value, 'Process')
        $value = $null

        $value = Read-HiddenPlainText 'Student B existing password (press Enter if unavailable)'
        [Environment]::SetEnvironmentVariable('STAGE9_STUDENT_B_PASSWORD', $value, 'Process')
        $value = $null
    }
    else {
        [Environment]::SetEnvironmentVariable('STAGE9_RESET_AGENCY_ID', $AgencyId, 'Process')
        $newPassword = Read-HiddenPlainText 'New password for the selected test agency'
        $confirmedPassword = Read-HiddenPlainText 'Confirm the new password'
        if ($newPassword -cne $confirmedPassword) {
            throw 'The two hidden new-password entries did not match; no database connection or update was made.'
        }
        [Environment]::SetEnvironmentVariable('STAGE9_NEW_AGENCY_PASSWORD', $newPassword, 'Process')
        $newPassword = $null
        $confirmedPassword = $null
    }

    Set-Location $backendDirectory
    & node '.\scripts\stage9-agency-credential-recovery.mjs'
    $nodeExitCode = $LASTEXITCODE
    Write-Output ('Credential tool exit code: ' + $nodeExitCode)
}
catch {
    Write-Error 'Credential tool could not start safely. No credential values were displayed.'
}
finally {
    foreach ($name in $secretNames) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    Set-Location $originalLocation
}
