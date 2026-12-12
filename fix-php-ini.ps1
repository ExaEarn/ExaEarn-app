$iniPath = "C:\Program Files\php-8.2\php.ini"

try {
    $caPath = (& python -c "import certifi; print(certifi.where())").Trim()
    if ($LASTEXITCODE -ne 0 -or -not $caPath) {
        throw "Python certifi CA bundle could not be found."
    }

    $content = Get-Content $iniPath -Raw
    $content = $content -replace '(?m)^;extension=pdo_pgsql', 'extension=pdo_pgsql'
    $content = $content -replace '(?m)^;extension=pgsql\r?\n', "extension=pgsql`r`n"
    $content = $content -replace '(?m)^;extension=pdo_sqlite', 'extension=pdo_sqlite'
    $content = $content -replace '(?m)^;extension=sqlite3\r?\n', "extension=sqlite3`r`n"
    $content = $content -replace '(?m)^;curl\.cainfo\s*=.*$', "curl.cainfo = $caPath"

    Set-Content -Path $iniPath -Value $content -NoNewline -ErrorAction Stop
    Write-Host "Done - PHP extensions and cURL CA bundle configured"
}
catch {
    Write-Error "Failed to update $iniPath. Re-run PowerShell as Administrator."
    exit 1
}
