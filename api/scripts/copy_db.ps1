# Copy your local What If XI player data (players, stats, venues, legends) to a hosted
# Postgres, e.g. Aiven:
#   .\api\scripts\copy_db.ps1                  # asks for the connection string (hidden)
#   .\api\scripts\copy_db.ps1 -Target "postgresql://user:pass@host/db?sslmode=require"
#   .\api\scripts\copy_db.ps1 -Ssh ubuntu@<server-ip>   # our own server (deploy/), over SSH
# Runs pg_dump/psql inside the local Postgres container, so nothing else needs
# installing.
#
# By default only the player-data tables are replaced; the app's own tables (drafts,
# challenges, auctions, seasons, the daily leaderboard) on the target are left alone,
# so refreshing the data never wipes what people have played. -Fresh copies the whole
# database instead (app tables empty), for setting up a new target.
param([string]$Target, [string]$Ssh, [string]$Key, [switch]$Fresh)

# No -Target: ask for it (input hidden, never echoed), so nothing secret is typed on
# the command line or kept in the shell history.
if (-not $Target -and -not $Ssh) {
    $secure = Read-Host "Paste the database connection string (Ctrl+V), then press Enter" -AsSecureString
    $Target = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}
# Accept what consoles copy around the address too (psql '...', quotes, spaces).
if ($Ssh) { }
elseif ($Target -match "postgres(ql)?://[^\s'`"]+") { $Target = $Matches[0] }
else { throw "That isn't a connection string: got $($Target.Length) characters with no postgresql:// in them. Copy it again and retry." }

$container = "gully11-postgres-1"
# Tables the pipeline loads (api/db/schema/players.sql); everything else belongs to the app.
$playerTables = @("players", "player_format_stats", "player_season_stats", "player_phase_stats",
                  "player_phase_form", "player_dismissals", "player_wicket_kinds", "player_venue_stats", "player_teams",
                  "player_opening", "player_matchups", "player_h2h", "player_splits", "player_portraits", "venues", "venue_format_stats",
                  "legends", "data_coverage")
if ($Fresh) {
    $appTables = docker exec $container psql -U gully11 -d gully11 -At -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public'" |
        Where-Object { $_ -and ($playerTables -notcontains $_) }
    $select = $appTables | ForEach-Object { "--exclude-table-data=$_" }
    Write-Host "Dumping the whole local database (app tables empty)..."
} else {
    $select = $playerTables | ForEach-Object { "--table=$_" }
    Write-Host "Dumping the local player data ($($playerTables.Count) tables; app tables on the target are kept)..."
}
docker exec $container pg_dump -U gully11 -d gully11 --no-owner --no-privileges --clean --if-exists @select -f /tmp/gully11.sql
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed" }

if ($Ssh) {
    # Our own server: its database only listens inside Docker, so send the dump over
    # SSH and load it there with the server's own psql, as one transaction.
    $sshArgs = @("-o", "StrictHostKeyChecking=accept-new")
    if ($Key) { $sshArgs += @("-i", $Key) }
    $local = Join-Path $env:TEMP "whatifxi-copy.sql"
    docker cp "${container}:/tmp/gully11.sql" $local
    docker exec $container rm /tmp/gully11.sql
    Write-Host "Sending it to $Ssh..."
    scp @sshArgs $local "${Ssh}:/tmp/whatifxi-copy.sql"
    if ($LASTEXITCODE -ne 0) { Remove-Item $local; throw "copying the dump to the server failed" }
    Remove-Item $local
    Write-Host "Loading it on the server (this replaces those tables there)..."
    $remote = "cd ~/whatifxi/deploy && sudo docker compose exec -T postgres psql -U whatifxi -d whatifxi -v ON_ERROR_STOP=1 -q -1 < /tmp/whatifxi-copy.sql; s=`$?; rm -f /tmp/whatifxi-copy.sql; exit `$s"
    ssh @sshArgs $Ssh $remote
    if ($LASTEXITCODE -ne 0) { throw "loading on the server failed (nothing was changed: it runs as one transaction)" }
    Write-Host "Done. Player rows on the server:"
    ssh @sshArgs $Ssh "cd ~/whatifxi/deploy && sudo docker compose exec -T postgres psql -U whatifxi -d whatifxi -At -c 'SELECT count(*) FROM players'"
    exit 0
}

Write-Host "Loading it into the target (this replaces those tables there)..."
docker exec $container psql "$Target" -v ON_ERROR_STOP=1 -q -1 -f /tmp/gully11.sql
if ($LASTEXITCODE -ne 0) { throw "loading into the target failed (nothing was changed: it runs as one transaction)" }
docker exec $container rm /tmp/gully11.sql

Write-Host "Done. Player rows on the target:"
docker exec $container psql "$Target" -At -c "SELECT count(*) FROM players"
