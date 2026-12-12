<?php

declare(strict_types=1);

use ExaEarn\CustodySigner\CustodySigner;
use ExaEarn\CustodySigner\ProtocolException;

require_once __DIR__.'/../src/CustodySigner.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

try {
    $signer = new CustodySigner();
    $method = (string) ($_SERVER['REQUEST_METHOD'] ?? '');
    $path = (string) ($_SERVER['REQUEST_URI'] ?? '');

    if ($method === 'GET' && $path === '/v1/health') {
        http_response_code(200);
        echo json_encode($signer->health(), JSON_THROW_ON_ERROR);
        exit;
    }

    $body = file_get_contents('php://input');
    if ($body === false) {
        throw new ProtocolException(400, 'invalid_request_body');
    }
    $signer->verifyAndRecord($method, $path, $body, [
        'timestamp' => $_SERVER['HTTP_X_EXAEARN_TIMESTAMP'] ?? '',
        'nonce' => $_SERVER['HTTP_X_EXAEARN_NONCE'] ?? '',
        'signature' => $_SERVER['HTTP_X_EXAEARN_SIGNATURE'] ?? '',
    ]);

    try {
        $request = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new ProtocolException(400, 'invalid_json');
    }
    if (!is_array($request)) {
        throw new ProtocolException(400, 'invalid_request');
    }

    $policy = json_decode((string) file_get_contents((string) getenv('CUSTODY_POLICY_FILE')), true, 512, JSON_THROW_ON_ERROR);
    $signer->validateIndependentPolicy($request, is_array($policy) ? $policy : []);
} catch (ProtocolException $exception) {
    http_response_code($exception->httpStatus);
    echo json_encode(['error' => $exception->errorCode], JSON_THROW_ON_ERROR);
} catch (Throwable $exception) {
    error_log('Custody gateway failed: '.$exception::class);
    http_response_code(503);
    echo json_encode(['error' => 'custody_gateway_unavailable'], JSON_THROW_ON_ERROR);
}
