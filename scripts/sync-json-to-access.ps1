param(
    [switch]$DryRun,
    [switch]$IncludeUpdates
)

$ErrorActionPreference = "Stop"
$dbPath = Join-Path $PSScriptRoot "..\Videojuegos.accdb"
$inDir = Join-Path $PSScriptRoot "..\apps\api\data\access-sync-out"
$backupDir = Join-Path $PSScriptRoot "..\apps\api\data\backups"

if (-not (Test-Path $inDir)) {
    throw "Missing export directory: $inDir. Run 'npm.cmd run db:export-to-access' first."
}
if (-not (Test-Path $dbPath)) {
    throw "Missing Access database: $dbPath"
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$collisionLogPath = Join-Path $inDir "collision-log-$timestamp.json"
$collisions = New-Object System.Collections.Generic.List[object]

if (-not $DryRun) {
    if (-not (Test-Path $backupDir)) {
        New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
    }
    $backupPath = Join-Path $backupDir "Videojuegos.accdb.bak-$timestamp"
    Copy-Item -Path $dbPath -Destination $backupPath -Force
    Write-Host "Backup created: $backupPath" -ForegroundColor Cyan
} else {
    Write-Host "DRY RUN MODE: No changes will be written to Videojuegos.accdb" -ForegroundColor Yellow
}

$connStr = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=$dbPath;"
$conn = New-Object System.Data.OleDb.OleDbConnection($connStr)
$conn.Open()

$stats = @{
    Inserted = 0
    Updated = 0
    Skipped = 0
    Collisions = 0
}

function Add-Collision($table, $appId, $reason, $row, $existingRow = $null) {
    $stats.Collisions++
    $collisions.Add([PSCustomObject]@{
        table       = $table
        appId       = $appId
        reason      = $reason
        appData     = $row
        accessData  = $existingRow
    })
}

function Load-Json($fileName) {
    $p = Join-Path $inDir $fileName
    if (-not (Test-Path $p)) { return @() }
    $raw = Get-Content -Path $p -Raw -Encoding UTF8
    $parsed = $raw | ConvertFrom-Json
    if ($null -eq $parsed) { return @() }
    if ($parsed -is [System.Array]) { return $parsed }
    return @($parsed)
}

function Read-AccessTable($tableName) {
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT * FROM [$tableName]"
    $adapter = New-Object System.Data.OleDb.OleDbDataAdapter($cmd)
    $dt = New-Object System.Data.DataTable
    [void]$adapter.Fill($dt)
    return $dt
}

function To-DbVal($val) {
    if ($null -eq $val) { return [DBNull]::Value }
    if ($val -is [string] -and $val -eq "") { return [DBNull]::Value }
    return $val
}

function Add-OleDbParam($cmd, $val) {
    $p = $cmd.CreateParameter()
    $p.Value = To-DbVal $val
    [void]$cmd.Parameters.Add($p)
}

function Norm-Str($v) {
    if ($null -eq $v -or $v -is [DBNull]) { return "" }
    return ([string]$v).Trim().ToLowerInvariant()
}

function Sync-NamedTable {
    param(
        [string]$TableName,
        [string]$JsonFile,
        [string]$NameCol,
        [string[]]$Cols,
        [hashtable]$FkRemap = @{}
    )

    $rows = Load-Json $JsonFile
    $dt = Read-AccessTable $TableName
    $byId = @{}
    $byName = @{}
    foreach ($r in $dt.Rows) {
        $idVal = [int]$r["Id"]
        $byId[$idVal] = $r
        $n = Norm-Str $r[$NameCol]
        if ($n -ne "" -and -not $byName.ContainsKey($n)) {
            $byName[$n] = $idVal
        }
    }

    $idMap = @{}
    foreach ($item in $rows) {
        $appId = [int]$item.Id
        $appName = Norm-Str $item.$NameCol

        # Remap any foreign key columns if provided
        foreach ($fkCol in $FkRemap.Keys) {
            $origFk = $item.$fkCol
            if ($null -ne $origFk -and $FkRemap[$fkCol].ContainsKey([int]$origFk)) {
                $item.$fkCol = $FkRemap[$fkCol][[int]$origFk]
            }
        }

        if ($byId.ContainsKey($appId)) {
            $existing = $byId[$appId]
            $existingName = Norm-Str $existing[$NameCol]
            if ($existingName -ne $appName) {
                Add-Collision $TableName $appId "ID collision: Access row #$appId has different $NameCol ('$($existing[$NameCol])' vs '$($item.$NameCol)')" $item @{ Id = $appId; $NameCol = $existing[$NameCol] }
                continue
            }
            $idMap[$appId] = $appId
            if ($IncludeUpdates) {
                $changed = $false
                foreach ($c in $Cols) {
                    $a = if ($null -eq $item.$c) { "" } else { [string]$item.$c }
                    $b = if ($existing[$c] -is [DBNull] -or $null -eq $existing[$c]) { "" } else { [string]$existing[$c] }
                    if ($a -ne $b) { $changed = $true; break }
                }
                if ($changed) {
                    if (-not $DryRun) {
                        $setClause = ($Cols | ForEach-Object { "[$_] = ?" }) -join ", "
                        $upd = $conn.CreateCommand()
                        $upd.CommandText = "UPDATE [$TableName] SET $setClause WHERE [Id] = ?"
                        foreach ($c in $Cols) { Add-OleDbParam $upd $item.$c }
                        Add-OleDbParam $upd $appId
                        [void]$upd.ExecuteNonQuery()
                    }
                    $stats.Updated++
                } else {
                    $stats.Skipped++
                }
            } else {
                $stats.Skipped++
            }
        } elseif ($appName -ne "" -and $byName.ContainsKey($appName)) {
            $existingId = $byName[$appName]
            $idMap[$appId] = $existingId
            Add-Collision $TableName $appId "Name already exists in Access under Id #$existingId ('$($item.$NameCol)'); remapped references without duplicating" $item @{ Id = $existingId }
        } else {
            if (-not $DryRun) {
                try {
                    $colList = ($Cols | ForEach-Object { "[$_]" }) -join ", "
                    $qList = ($Cols | ForEach-Object { "?" }) -join ", "
                    $ins = $conn.CreateCommand()
                    $ins.CommandText = "INSERT INTO [$TableName] ($colList) VALUES ($qList)"
                    foreach ($c in $Cols) { Add-OleDbParam $ins $item.$c }
                    [void]$ins.ExecuteNonQuery()

                    $idCmd = $conn.CreateCommand()
                    $idCmd.CommandText = "SELECT @@IDENTITY"
                    $newId = [int]$idCmd.ExecuteScalar()
                    $idMap[$appId] = $newId
                    $stats.Inserted++
                } catch {
                    Add-Collision $TableName $appId "Insert failed: $($_.Exception.Message)" $item $null
                }
            } else {
                $idMap[$appId] = $appId
                $stats.Inserted++
            }
        }
    }
    return $idMap
}

function Sync-EntryTable {
    param(
        [string]$TableName,
        [string]$JsonFile,
        [string[]]$Cols,
        [string]$IdentityMatchCol,
        [hashtable]$FkRemap = @{}
    )

    $rows = Load-Json $JsonFile
    $dt = Read-AccessTable $TableName
    $byId = @{}
    foreach ($r in $dt.Rows) {
        $byId[[int]$r["Id"]] = $r
    }

    foreach ($item in $rows) {
        $appId = [int]$item.Id
        foreach ($fkCol in $FkRemap.Keys) {
            $origFk = $item.$fkCol
            if ($null -ne $origFk -and $FkRemap[$fkCol].ContainsKey([int]$origFk)) {
                $item.$fkCol = $FkRemap[$fkCol][[int]$origFk]
            }
        }

        if ($byId.ContainsKey($appId)) {
            $existing = $byId[$appId]
            if ($IdentityMatchCol) {
                $a = if ($null -eq $item.$IdentityMatchCol) { "" } else { [string]$item.$IdentityMatchCol }
                $b = if ($existing[$IdentityMatchCol] -is [DBNull] -or $null -eq $existing[$IdentityMatchCol]) { "" } else { [string]$existing[$IdentityMatchCol] }
                if ($a -ne $b) {
                    Add-Collision $TableName $appId "Entry ID collision: Access row #$appId has $IdentityMatchCol='$b' vs app '$a'" $item @{ Id = $appId; $IdentityMatchCol = $b }
                    continue
                }
            }
            if ($IncludeUpdates) {
                $changed = $false
                foreach ($c in $Cols) {
                    $a = if ($null -eq $item.$c) { "" } else { [string]$item.$c }
                    $b = if ($existing[$c] -is [DBNull] -or $null -eq $existing[$c]) { "" } else { [string]$existing[$c] }
                    if ($a -ne $b) { $changed = $true; break }
                }
                if ($changed) {
                    if (-not $DryRun) {
                        try {
                            $setClause = ($Cols | ForEach-Object { "[$_] = ?" }) -join ", "
                            $upd = $conn.CreateCommand()
                            $upd.CommandText = "UPDATE [$TableName] SET $setClause WHERE [Id] = ?"
                            foreach ($c in $Cols) { Add-OleDbParam $upd $item.$c }
                            Add-OleDbParam $upd $appId
                            [void]$upd.ExecuteNonQuery()
                            $stats.Updated++
                        } catch {
                            Add-Collision $TableName $appId "Update failed: $($_.Exception.Message)" $item $null
                        }
                    } else {
                        $stats.Updated++
                    }
                } else {
                    $stats.Skipped++
                }
            } else {
                $stats.Skipped++
            }
        } else {
            if (-not $DryRun) {
                try {
                    $colList = ($Cols | ForEach-Object { "[$_]" }) -join ", "
                    $qList = ($Cols | ForEach-Object { "?" }) -join ", "
                    $ins = $conn.CreateCommand()
                    $ins.CommandText = "INSERT INTO [$TableName] ($colList) VALUES ($qList)"
                    foreach ($c in $Cols) { Add-OleDbParam $ins $item.$c }
                    [void]$ins.ExecuteNonQuery()
                    $stats.Inserted++
                } catch {
                    Add-Collision $TableName $appId "Insert failed: $($_.Exception.Message)" $item $null
                }
            } else {
                $stats.Inserted++
            }
        }
    }
}

try {
    $companyMap = Sync-NamedTable "Compañia" "companies.json" "Nombre" @("Nombre", "Web")
    $devMap     = Sync-NamedTable "Desarroladora" "developers.json" "Nombre" @("Nombre", "Web")
    $platMap    = Sync-NamedTable "Plataforma" "platforms.json" "Nombre" @("Abreviatura", "Nombre", "idCompania", "Lanzamiento", "Generacion") @{ idCompania = $companyMap }
    $genreMap   = Sync-NamedTable "Generos" "genres.json" "Nombre" @("Abreviatura", "Nombre")
    $storeMap   = Sync-NamedTable "Tienda" "stores.json" "Nombre" @("Nombre", "Web")
    $seriesMap  = Sync-NamedTable "Serie" "series.json" "Nombre" @("Nombre", "Compania", "Desarrolladora") @{ Compania = $companyMap; Desarrolladora = $devMap }
    $gameMap    = Sync-NamedTable "Videojuego" "games.json" "Nombre" @("Nombre", "Diminutivo", "PlataformaOrig", "Genero", "Lanzamiento", "Compania", "Desarrolladora", "Serie") @{ PlataformaOrig = $platMap; Genero = $genreMap; Compania = $companyMap; Desarrolladora = $devMap; Serie = $seriesMap }
    $nfcTypeMap = Sync-NamedTable "TiposFiguraNFC" "nfc_figure_types.json" "Nombre" @("Nombre", "Compania") @{ Compania = $companyMap }
    $nfcSerMap  = Sync-NamedTable "SerieFiguraNFC" "nfc_figure_series.json" "Nombre" @("Nombre", "Tipo", "Compania") @{ Tipo = $nfcTypeMap; Compania = $companyMap }

    Sync-EntryTable "EntradaVideojuego" "game_entries.json" @("Videojuego", "Plataforma", "Fecha", "Precio", "Tienda", "Mercado", "EdicionEspecial", "Familia", "Descripcion", "Estado") "Videojuego" @{ Videojuego = $gameMap; Plataforma = $platMap; Tienda = $storeMap }
    Sync-EntryTable "EntradaPlataforma" "platform_entries.json" @("Plataforma", "Fecha", "Precio", "Tienda", "Descripcion", "Estado") "Plataforma" @{ Plataforma = $platMap; Tienda = $storeMap }
    Sync-EntryTable "Mandos" "controller_entries.json" @("Plataforma", "Incluido con consola", "Descripcion", "Fecha", "Precio", "Tienda", "Estado") "Plataforma" @{ Plataforma = $platMap; Tienda = $storeMap }
    Sync-EntryTable "Accesorios" "accessory_entries.json" @("Descripcion", "Plataforma", "Incluido con consola", "Fecha", "Precio", "Tienda", "Estado", "Detalles") "Plataforma" @{ Plataforma = $platMap; Tienda = $storeMap }
    Sync-EntryTable "ConsolaEmuladora" "emulation_console_entries.json" @("Nombre", "Fecha compra", "Precio", "Tienda") "Nombre" @{ Tienda = $storeMap }
    Sync-EntryTable "Figura NFC" "nfc_figure_entries.json" @("Tipo", "Nombre", "Serie", "Juego", "Fecha", "Precio", "Tienda", "Familia", "Detalles") "Nombre" @{ Tipo = $nfcTypeMap; Serie = $nfcSerMap; Juego = $gameMap; Tienda = $storeMap }
    Sync-EntryTable "Steelbooks" "steelbook_entries.json" @("Juego", "Plataforma", "Fecha", "Precio", "Tienda", "Detalles", "ConJuego") "Juego" @{ Juego = $gameMap; Plataforma = $platMap; Tienda = $storeMap }
    Sync-EntryTable "Guia" "guide_entries.json" @("Juego", "Idioma", "Fecha", "Precio", "Tienda", "Detalles") "Juego" @{ Juego = $gameMap; Tienda = $storeMap }
    Sync-EntryTable "Libro de Arte" "artbook_entries.json" @("Título", "Juego", "Fecha", "Precio", "Tienda", "Detalles") "Título" @{ Juego = $gameMap; Tienda = $storeMap }
}
finally {
    $conn.Close()
}

if ($collisions.Count -gt 0) {
    $collisions | ConvertTo-Json -Depth 6 | Out-File -FilePath $collisionLogPath -Encoding UTF8
    Write-Host "WARNING: $($collisions.Count) collision(s)/error(s) logged to: $collisionLogPath" -ForegroundColor Red
} else {
    Write-Host "No data collisions detected." -ForegroundColor Green
}

Write-Host ("Summary -> Inserted: {0}, Updated: {1}, Skipped: {2}, Collisions/Errors: {3}" -f $stats.Inserted, $stats.Updated, $stats.Skipped, $stats.Collisions) -ForegroundColor Cyan
