$caPath = (& python -c "import certifi; print(certifi.where())").Trim()

if ($LASTEXITCODE -ne 0 -or -not $caPath) {
    Write-Error "Python certifi CA bundle could not be found."
    exit 1
}

Push-Location backend/api-gateway/public

& php `
    -d "curl.cainfo=$caPath" `
    -d extension=gd `
    -d extension=pdo_pgsql `
    -d extension=pgsql `
    -S 127.0.0.1:8000 `
    ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php

Pop-Location
