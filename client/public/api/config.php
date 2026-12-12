<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

$turnstile = require __DIR__ . '/turnstile-secrets.php';
$siteKey = trim((string)($turnstile['site_key'] ?? ''));
$secretKey = trim((string)($turnstile['secret_key'] ?? ''));
$configured = $siteKey !== '' && $secretKey !== ''
    && !str_starts_with($siteKey, 'PASTE_')
    && !str_starts_with($secretKey, 'PASTE_');

echo json_encode([
  'turnstile' => [
    'enabled' => $configured,
    'required' => true,
    'siteKey' => $configured ? $siteKey : '',
    'testMode' => false
  ]
], JSON_UNESCAPED_SLASHES);
