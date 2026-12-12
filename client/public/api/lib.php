<?php
declare(strict_types=1);

const STELLAR_QUOTE_RECIPIENTS = [
  'sangi@stellartrans.co.za',
  'valerio@stellartrans.co.za'
];
const STELLAR_FROM_EMAIL = 'sangi@stellartrans.co.za';
const STELLAR_OFFICE_PHONE = '+27 11 452 9958';

function json_response(array $payload, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, max-age=0');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function clean_text(mixed $value, int $max = 1000): string {
    $text = trim((string)($value ?? ''));
    $text = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $text) ?? '';
    $text = strip_tags($text);
    return function_exists('mb_substr') ? mb_substr($text, 0, $max, 'UTF-8') : substr($text, 0, $max);
}

function valid_email(string $value): bool {
    return strlen($value) <= 180 && filter_var($value, FILTER_VALIDATE_EMAIL) !== false;
}

function valid_phone(string $value): bool {
    return preg_match('/^[+()\d\s-]{7,50}$/', $value) === 1;
}

function client_ip(): string {
    // Cloudbric/proxies may forward the visitor IP. Only use the first syntactically valid address.
    foreach (['HTTP_CF_CONNECTING_IP', 'HTTP_X_FORWARDED_FOR', 'REMOTE_ADDR'] as $key) {
        $raw = $_SERVER[$key] ?? '';
        foreach (explode(',', (string)$raw) as $candidate) {
            $candidate = trim($candidate);
            if (filter_var($candidate, FILTER_VALIDATE_IP)) return $candidate;
        }
    }
    return 'unknown';
}



function stellar_turnstile_settings(): array {
    static $settings = null;
    if (is_array($settings)) return $settings;
    $settings = require __DIR__ . '/turnstile-secrets.php';
    return is_array($settings) ? $settings : [];
}

function stellar_turnstile_is_configured(): bool {
    $cfg = stellar_turnstile_settings();
    $site = trim((string)($cfg['site_key'] ?? ''));
    $secret = trim((string)($cfg['secret_key'] ?? ''));
    return $site !== '' && $secret !== ''
        && !str_starts_with($site, 'PASTE_')
        && !str_starts_with($secret, 'PASTE_');
}

function validate_turnstile_or_fail(string $token, string $remoteIp): void {
    if (!stellar_turnstile_is_configured()) {
        json_response([
            'message' => 'Human verification is not configured on the server. Please contact the Stellar office.',
            'code' => 'TURNSTILE_FAILED'
        ], 503);
    }
    if ($token === '') {
        json_response([
            'message' => 'Please complete the human verification before submitting.',
            'code' => 'TURNSTILE_FAILED'
        ], 400);
    }

    $cfg = stellar_turnstile_settings();
    $payload = http_build_query([
        'secret' => (string)$cfg['secret_key'],
        'response' => $token,
        'remoteip' => $remoteIp !== 'unknown' ? $remoteIp : '',
        'idempotency_key' => bin2hex(random_bytes(16)),
    ]);

    $raw = false;
    if (function_exists('curl_init')) {
        $ch = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
        ]);
        $raw = curl_exec($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($raw === false || $httpCode < 200 || $httpCode >= 300) $raw = false;
    }

    if ($raw === false) {
        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/x-www-form-urlencoded\r\n",
                'content' => $payload,
                'timeout' => 8,
                'ignore_errors' => true,
            ],
        ]);
        $raw = @file_get_contents('https://challenges.cloudflare.com/turnstile/v0/siteverify', false, $context);
    }

    if ($raw === false) {
        json_response([
            'message' => 'Human verification is temporarily unavailable. Please try again.',
            'code' => 'TURNSTILE_FAILED'
        ], 503);
    }

    $result = json_decode((string)$raw, true);
    if (!is_array($result) || empty($result['success'])) {
        json_response([
            'message' => 'Human verification failed or expired. Please try again.',
            'code' => 'TURNSTILE_FAILED'
        ], 400);
    }

    $allowedHosts = array_map('strtolower', array_map('strval', (array)($cfg['allowed_hostnames'] ?? [])));
    $verifiedHost = strtolower(trim((string)($result['hostname'] ?? '')));
    if ($allowedHosts && !in_array($verifiedHost, $allowedHosts, true)) {
        json_response([
            'message' => 'Human verification could not be confirmed for this website.',
            'code' => 'TURNSTILE_FAILED'
        ], 400);
    }

    $expectedAction = trim((string)($cfg['expected_action'] ?? 'quote_request'));
    $verifiedAction = trim((string)($result['action'] ?? ''));
    if ($expectedAction !== '' && $verifiedAction !== '' && $verifiedAction !== $expectedAction) {
        json_response([
            'message' => 'Human verification could not be confirmed.',
            'code' => 'TURNSTILE_FAILED'
        ], 400);
    }
}

function rate_limit_or_fail(string $ip, int $limit = 5, int $windowSeconds = 900): void {
    $dir = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'stellar_quote_rate';
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    $file = $dir . DIRECTORY_SEPARATOR . hash('sha256', $ip) . '.json';
    $now = time();
    $entries = [];
    if (is_file($file)) {
        $decoded = json_decode((string)@file_get_contents($file), true);
        if (is_array($decoded)) $entries = $decoded;
    }
    $entries = array_values(array_filter($entries, fn($ts) => is_int($ts) && $ts > $now - $windowSeconds));
    if (count($entries) >= $limit) {
        json_response(['message' => 'Too many quotation attempts were received. Please wait 15 minutes, or contact the Stellar office directly.'], 429);
    }
    $entries[] = $now;
    @file_put_contents($file, json_encode($entries), LOCK_EX);
}

function pdf_escape(string $text): string {
    $converted = @iconv('UTF-8', 'Windows-1252//TRANSLIT//IGNORE', $text);
    if ($converted === false) $converted = $text;
    return str_replace(['\\', '(', ')', "\r", "\n"], ['\\\\', '\\(', '\\)', ' ', ' '], $converted);
}

function pdf_text_line(string $text, float $x, float $y, float $size = 10, bool $bold = false): string {
    $font = $bold ? 'F2' : 'F1';
    return "BT /{$font} {$size} Tf 1 0 0 1 {$x} {$y} Tm (" . pdf_escape($text) . ") Tj ET\n";
}

function wrap_pdf_text(string $text, int $width = 78): array {
    $text = preg_replace('/\s+/u', ' ', trim($text)) ?? '';
    if ($text === '') return [''];
    $words = preg_split('/\s+/u', $text) ?: [];
    $lines = [];
    $line = '';
    foreach ($words as $word) {
        $candidate = $line === '' ? $word : $line . ' ' . $word;
        $candidateLength = function_exists('mb_strlen') ? mb_strlen($candidate, 'UTF-8') : strlen($candidate);
        if ($candidateLength > $width && $line !== '') {
            $lines[] = $line;
            $line = $word;
        } else {
            $line = $candidate;
        }
    }
    if ($line !== '') $lines[] = $line;
    return $lines ?: [''];
}

function create_quote_pdf(array $q): string {
    $rows = [
        ['Reference', $q['reference']],
        ['Full name', $q['name']],
        ['Company', $q['company'] ?: 'Not supplied'],
        ['Email', $q['email']],
        ['Phone', $q['phone']],
        ['Product / cargo', $q['cargo']],
        ['Approximate quantity', $q['quantity'] ?: 'Not supplied'],
        ['Hazardous cargo', $q['hazardous']],
        ['Preferred service', $q['service'] ?: 'Not selected'],
        ['Frequency', $q['frequency'] ?: 'Not selected'],
        ['Collection point', $q['pickup']],
        ['Delivery point', $q['destination']],
        ['Collection date', $q['collectionDate'] ?: 'Not supplied'],
        ['Required delivery date', $q['deliveryDate'] ?: 'Not supplied'],
        ['Additional details', $q['details'] ?: 'None'],
        ['Submitted', $q['createdAt']],
    ];

    $pages = [];
    $content = '';
    $y = 790;
    $startPage = function() use (&$content, &$y, $q): void {
        $content = "0.02 0.11 0.20 rg 0 770 595 72 re f\n";
        $content .= "1 1 1 rg\n" . pdf_text_line('STELLAR TRANSPORT', 42, 810, 21, true);
        $content .= pdf_text_line('FORMAL TRANSPORT QUOTE REQUEST', 42, 786, 11, true);
        $content .= "0.05 0.16 0.27 rg\n";
        $y = 742;
        $content .= pdf_text_line('This document records a customer quotation request. It is not a final commercial quotation.', 42, $y, 8, false);
        $y -= 28;
    };
    $finishPage = function() use (&$content, &$pages): void {
        $content .= "0.38 0.45 0.53 rg\n";
        $content .= pdf_text_line('Stellar Transport | Office +27 11 452 9958 | stellartrans.co.za', 42, 28, 8, false);
        $pages[] = $content;
    };

    $startPage();
    foreach ($rows as [$label, $value]) {
        $valueLines = wrap_pdf_text((string)$value, 72);
        $needed = 18 + (count($valueLines) * 14) + 7;
        if ($y - $needed < 55) {
            $finishPage();
            $startPage();
        }
        $content .= "0.04 0.25 0.49 rg\n" . pdf_text_line($label, 42, $y, 9, true);
        $y -= 15;
        $content .= "0.12 0.18 0.25 rg\n";
        foreach ($valueLines as $line) {
            $content .= pdf_text_line($line, 42, $y, 10, false);
            $y -= 14;
        }
        $content .= "0.86 0.89 0.92 RG 42 " . ($y - 2) . " m 553 " . ($y - 2) . " l S\n";
        $y -= 11;
    }
    $finishPage();

    $objects = [];
    $objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    $objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
    $objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
    $kids = [];
    $objNo = 5;
    foreach ($pages as $stream) {
        $pageObj = $objNo++;
        $contentObj = $objNo++;
        $kids[] = "{$pageObj} 0 R";
        $objects[$pageObj] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {$contentObj} 0 R >>";
        $objects[$contentObj] = "<< /Length " . strlen($stream) . " >>\nstream\n{$stream}endstream";
    }
    $objects[2] = '<< /Type /Pages /Kids [' . implode(' ', $kids) . '] /Count ' . count($kids) . ' >>';
    ksort($objects);

    $pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    $offsets = [0 => 0];
    foreach ($objects as $num => $body) {
        $offsets[$num] = strlen($pdf);
        $pdf .= "{$num} 0 obj\n{$body}\nendobj\n";
    }
    $xref = strlen($pdf);
    $maxObj = max(array_keys($objects));
    $pdf .= "xref\n0 " . ($maxObj + 1) . "\n0000000000 65535 f \n";
    for ($i=1; $i <= $maxObj; $i++) {
        $pdf .= sprintf('%010d 00000 n ', $offsets[$i] ?? 0) . "\n";
    }
    $pdf .= "trailer\n<< /Size " . ($maxObj + 1) . " /Root 1 0 R >>\nstartxref\n{$xref}\n%%EOF";
    return $pdf;
}

function email_quote(array $q, string $pdf): array {
    $subject = 'Stellar Transport quote request ' . $q['reference'];
    $boundary = '=_stellar_' . bin2hex(random_bytes(12));
    $headers = [
        'MIME-Version: 1.0',
        'From: Stellar Transport Website <' . STELLAR_FROM_EMAIL . '>',
        'Reply-To: ' . $q['email'],
        'Content-Type: multipart/mixed; boundary="' . $boundary . '"',
        'X-Mailer: StellarTransportWebsite'
    ];

    $bodyText = "New Stellar Transport quotation request\r\n\r\n" .
        "Reference: {$q['reference']}\r\n" .
        "Name: {$q['name']}\r\nCompany: {$q['company']}\r\nEmail: {$q['email']}\r\nPhone: {$q['phone']}\r\n" .
        "Cargo: {$q['cargo']}\r\nQuantity: {$q['quantity']}\r\nHazardous: {$q['hazardous']}\r\n" .
        "Service: {$q['service']}\r\nFrequency: {$q['frequency']}\r\n" .
        "Collection: {$q['pickup']}\r\nDelivery: {$q['destination']}\r\n" .
        "Collection date: {$q['collectionDate']}\r\nDelivery date: {$q['deliveryDate']}\r\n" .
        "Details: {$q['details']}\r\n\r\nA formal PDF record is attached.";

    $message = "--{$boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n{$bodyText}\r\n";
    $message .= "--{$boundary}\r\nContent-Type: application/pdf; name=\"{$q['reference']}.pdf\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"{$q['reference']}.pdf\"\r\n\r\n";
    $message .= chunk_split(base64_encode($pdf)) . "\r\n--{$boundary}--\r\n";

    $delivered = 0;
    foreach (STELLAR_QUOTE_RECIPIENTS as $recipient) {
        if (@mail($recipient, $subject, $message, implode("\r\n", $headers))) $delivered++;
    }
    return ['delivered' => $delivered, 'total' => count(STELLAR_QUOTE_RECIPIENTS)];
}
