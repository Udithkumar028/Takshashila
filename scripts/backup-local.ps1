$ErrorActionPreference = "Stop"
$repositoryRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $repositoryRoot

$backupDirectory = Join-Path $repositoryRoot "backups"
New-Item -ItemType Directory -Force -Path $backupDirectory | Out-Null
$date = Get-Date -Format "yyyyMMdd"
$schemaPath = Join-Path $backupDirectory "takshasila-schema-$date.sql"
$dataPath = Join-Path $backupDirectory "takshasila-data-$date.sql"

npx supabase db dump --local --file $schemaPath
if ($LASTEXITCODE -ne 0) {
  throw "Local schema backup failed with exit code $LASTEXITCODE."
}

npx supabase db dump --local --data-only --file $dataPath
if ($LASTEXITCODE -ne 0) {
  throw "Local data backup failed with exit code $LASTEXITCODE."
}

Write-Output "Local database backup completed for $date."
