[CmdletBinding()]
param(
    [string]$BackupRoot = (Join-Path $env:USERPROFILE "Documents\RHRUFC-Encrypted-Backups")
)

$ErrorActionPreference = "Stop"
$ProjectRef = "muxxlewtqhpckhoqeinn"

function Assert-Command([string]$Name) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required command '$Name' was not found. Install it and reopen PowerShell."
    }
}

Assert-Command "supabase"
Assert-Command "docker"

Write-Host "Checking Docker is running..."
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw "Docker is not running. Start Docker Desktop and retry." }

Write-Host "IMPORTANT: the backup contains club and children's personal data."
Write-Host "Choose a BitLocker-encrypted destination and keep a second encrypted copy elsewhere."
$confirmation = Read-Host "Type ENCRYPTED to confirm the destination is encrypted"
if ($confirmation -cne "ENCRYPTED") { throw "Encrypted destination was not confirmed. No backup was started." }

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$target = Join-Path $BackupRoot "$ProjectRef-$timestamp"
New-Item -ItemType Directory -Path $target -Force | Out-Null

$secureConnection = Read-Host "Enter the Supabase Session Pooler connection string (input hidden)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureConnection)
$plainConnection = $null

try {
    $plainConnection = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ([string]::IsNullOrWhiteSpace($plainConnection) -or $plainConnection -notmatch '^postgres(ql)?://') {
        throw "The supplied value does not look like a PostgreSQL connection string."
    }

    $env:SUPABASE_DB_URL = $plainConnection

    $exports = @(
        @{ Name = "roles.sql"; Args = @("--role-only") },
        @{ Name = "schema.sql"; Args = @() },
        @{ Name = "data.sql"; Args = @("--use-copy", "--data-only", "-x", "storage.buckets_vectors", "-x", "storage.vector_indexes") }
    )

    foreach ($export in $exports) {
        $destination = Join-Path $target $export.Name
        Write-Host "Exporting $($export.Name)..."
        $cliArgs = @("db", "dump", "--db-url", $env:SUPABASE_DB_URL, "-f", $destination) + $export.Args
        & supabase @cliArgs
        if ($LASTEXITCODE -ne 0) { throw "Supabase CLI export failed for $($export.Name) with exit code $LASTEXITCODE." }
        if (-not (Test-Path -LiteralPath $destination) -or (Get-Item -LiteralPath $destination).Length -le 0) {
            throw "Expected export file is missing or empty: $($export.Name)"
        }
    }

    $hashes = foreach ($file in Get-ChildItem -LiteralPath $target -File | Sort-Object Name) {
        $hash = Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256
        [ordered]@{
            file = $file.Name
            bytes = $file.Length
            sha256 = $hash.Hash
        }
    }

    $manifest = [ordered]@{
        project_ref = $ProjectRef
        exported_at_utc = (Get-Date).ToUniversalTime().ToString("o")
        postgres_major = 17
        supabase_cli_version = ((supabase --version | Out-String).Trim())
        exports = @($hashes)
        storage_objects_exported_by_this_script = $false
        restore_tested = $false
    }
    $manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $target "manifest.json") -Encoding UTF8

    Write-Host ""
    Write-Host "Database export files created and hashed:"
    Get-ChildItem -LiteralPath $target -File | Select-Object Name, Length | Format-Table -AutoSize
    Write-Host "Manifest: $(Join-Path $target 'manifest.json')"
    Write-Warning "Storage object bytes are NOT included. Export them separately, then copy this folder to a second encrypted location."
    Write-Warning "Restore is NOT yet proven. Complete an isolated restore drill before treating this as a verified backup."
}
finally {
    Remove-Item Env:SUPABASE_DB_URL -ErrorAction SilentlyContinue
    $plainConnection = $null
    if ($bstr -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    if ($secureConnection) { $secureConnection.Dispose() }
}
