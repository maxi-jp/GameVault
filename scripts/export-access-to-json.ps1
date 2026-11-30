$ErrorActionPreference = "Stop"
$dbPath = Join-Path $PSScriptRoot "..\Videojuegos.accdb"
$outDir = Join-Path $PSScriptRoot "..\apps\api\data\access-export"

if (-not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
}

$connStr = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=$dbPath;"
$conn = New-Object System.Data.OleDb.OleDbConnection($connStr)
$conn.Open()

$tableMap = @{
    "Compañia"          = "companies.json"
    "Desarroladora"     = "developers.json"
    "Plataforma"        = "platforms.json"
    "Generos"           = "genres.json"
    "Estado"            = "conditions.json"
    "Mercado"           = "markets.json"
    "Tienda"            = "stores.json"
    "Serie"             = "series.json"
    "Videojuego"        = "games.json"
    "TiposFiguraNFC"    = "nfc_figure_types.json"
    "SerieFiguraNFC"    = "nfc_figure_series.json"
    "EntradaVideojuego" = "game_entries.json"
    "EntradaPlataforma" = "platform_entries.json"
    "Mandos"            = "controller_entries.json"
    "Accesorios"        = "accessory_entries.json"
    "ConsolaEmuladora"  = "emulation_console_entries.json"
    "Figura NFC"        = "nfc_figure_entries.json"
    "Steelbooks"        = "steelbook_entries.json"
    "Guia"              = "guide_entries.json"
    "Libro de Arte"     = "artbook_entries.json"
}

foreach ($entry in $tableMap.GetEnumerator()) {
    $tableName = $entry.Key
    $fileName = $entry.Value
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT * FROM [$tableName] ORDER BY Id"
    $adapter = New-Object System.Data.OleDb.OleDbDataAdapter($cmd)
    $dt = New-Object System.Data.DataTable
    [void]$adapter.Fill($dt)

    $rows = New-Object System.Collections.Generic.List[object]
    foreach ($r in $dt.Rows) {
        $obj = [ordered]@{}
        foreach ($col in $dt.Columns) {
            $val = $r[$col.ColumnName]
            if ($val -is [System.DBNull]) {
                $obj[$col.ColumnName] = $null
            } elseif ($val -is [DateTime]) {
                $obj[$col.ColumnName] = $val.ToString("yyyy-MM-dd")
            } else {
                $obj[$col.ColumnName] = $val
            }
        }
        $rows.Add($obj)
    }

    $json = $rows | ConvertTo-Json -Depth 5 -Compress
    if ($rows.Count -eq 1) {
        $json = "[$json]"
    } elseif ($rows.Count -eq 0) {
        $json = "[]"
    }
    $outPath = Join-Path $outDir $fileName
    [System.IO.File]::WriteAllText($outPath, $json, [System.Text.UTF8Encoding]::new($false))
    Write-Output ("Exported {0} ({1} records) -> {2}" -f $tableName, $rows.Count, $fileName)
}

$conn.Close()
Write-Output "All 20 tables exported successfully."
