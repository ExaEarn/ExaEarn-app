<?php

declare(strict_types=1);

$autoload = dirname(__DIR__).'/vendor/autoload.php';
if (!is_file($autoload)) {
    throw new RuntimeException('Laravel test dependencies are missing.');
}

require $autoload;

$required = [
    'EXAEARN_TEST_PGHOST' => 'DB_HOST',
    'EXAEARN_TEST_PGPORT' => 'DB_PORT',
    'EXAEARN_TEST_PGDATABASE' => 'DB_DATABASE',
    'EXAEARN_TEST_PGUSER' => 'DB_USERNAME',
    'EXAEARN_TEST_PGPASSWORD' => 'DB_PASSWORD',
];

$values = [];
foreach ($required as $source => $target) {
    $value = getenv($source);
    if ($value === false) {
        throw new RuntimeException("Set {$source} to use the disposable PostgreSQL test database.");
    }
    $values[$target] = $value;
}

$host = strtolower($values['DB_HOST']);
if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true)) {
    throw new RuntimeException('Laravel tests may connect only to a loopback PostgreSQL host.');
}
if (!preg_match('/^exaearn_test_[a-z0-9_]+$/', $values['DB_DATABASE'])) {
    throw new RuntimeException('Laravel tests require a database name beginning with exaearn_test_.');
}
if (!preg_match('/^[0-9]{1,5}$/', $values['DB_PORT']) || (int) $values['DB_PORT'] < 1 || (int) $values['DB_PORT'] > 65535) {
    throw new RuntimeException('EXAEARN_TEST_PGPORT must be a valid TCP port.');
}

putenv('DB_CONNECTION=pgsql');
$_ENV['DB_CONNECTION'] = 'pgsql';
$_SERVER['DB_CONNECTION'] = 'pgsql';
foreach ($values as $name => $value) {
    putenv("{$name}={$value}");
    $_ENV[$name] = $value;
    $_SERVER[$name] = $value;
}
