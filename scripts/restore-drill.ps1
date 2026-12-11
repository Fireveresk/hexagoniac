param(
  [string]$Dump = '',
  [string]$EnvFile = '.env.production',
  [string]$ComposeFile = 'docker-compose.prod.yml'
)

$ErrorActionPreference = 'Stop'

function Invoke-Compose {
  param([string[]]$ComposeArgs)
  & docker compose --env-file $EnvFile -f $ComposeFile @ComposeArgs
  if ($LASTEXITCODE -ne 0) {
    throw "docker compose failed with exit code $LASTEXITCODE"
  }
}

if (-not (Test-Path $EnvFile)) {
  throw "Missing $EnvFile"
}

$envLines = Get-Content $EnvFile
$backupDirLine = $envLines | Where-Object { $_ -match '^BACKUP_HOST_DIR=' } | Select-Object -First 1
$backupDir = if ($backupDirLine) { $backupDirLine.Substring('BACKUP_HOST_DIR='.Length).Trim() } else { './backups' }
if (-not [System.IO.Path]::IsPathRooted($backupDir)) {
  $backupDir = Join-Path (Get-Location) $backupDir
}

if (-not $Dump) {
  $latest = Get-ChildItem -Path $backupDir -Filter '*.dump' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime | Select-Object -Last 1
  if (-not $latest) { throw "No dumps in $backupDir" }
  $Dump = $latest.FullName
}
if (-not (Test-Path $Dump)) { throw "Dump not found: $Dump" }

$shaFile = "$Dump.sha256"
if (Test-Path $shaFile) {
  $expected = (Get-Content $shaFile -TotalCount 1).Split(' ')[0].ToLowerInvariant()
  $actual = (Get-FileHash -Algorithm SHA256 -Path $Dump).Hash.ToLowerInvariant()
  if ($expected -ne $actual) { throw 'SHA256 mismatch' }
  Write-Host 'SHA256: ok'
}

$name = Split-Path -Leaf $Dump
Write-Host "Restoring $name into hexrealms_restore"

Invoke-Compose @('exec', '-T', 'postgres', 'dropdb', '-U', 'hexrealms', '--if-exists', 'hexrealms_restore')
Invoke-Compose @('exec', '-T', 'postgres', 'createdb', '-U', 'hexrealms', 'hexrealms_restore')
Invoke-Compose @('exec', '-T', 'postgres', 'pg_restore', '-U', 'hexrealms', '-d', 'hexrealms_restore', '--no-owner', "/backups/$name")

Write-Host 'Restored database counts:'
Invoke-Compose @(
  'exec', '-T', 'postgres', 'psql', '-U', 'hexrealms', '-d', 'hexrealms_restore', '-c',
  'select (select count(*) from worlds) as worlds, (select count(*) from characters) as characters, (select count(*) from schema_migrations) as migrations;'
)

$counts = & docker compose --env-file $EnvFile -f $ComposeFile exec -T postgres psql -U hexrealms -d hexrealms_restore -tAc 'select count(*) from worlds; select count(*) from characters; select count(*) from schema_migrations;'
if ($LASTEXITCODE -ne 0) { throw 'Failed to read counts' }
$values = @($counts | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [int]$_ })
if ($values.Count -lt 3 -or $values[0] -lt 1 -or $values[1] -lt 1 -or $values[2] -lt 1) {
  throw "Restore drill failed: $($values -join ',')"
}

Write-Host "Restore drill ok: worlds=$($values[0]) characters=$($values[1]) migrations=$($values[2])"
