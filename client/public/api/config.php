<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');
echo json_encode([
  'turnstile' => [
    'enabled' => false,
    'required' => false,
    'siteKey' => '',
    'testMode' => false
  ]
], JSON_UNESCAPED_SLASHES);
