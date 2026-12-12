<?php
declare(strict_types=1);
require_once __DIR__ . '/lib.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    json_response(['message' => 'Method not allowed.'], 405);
}

$contentType = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
if (!str_contains($contentType, 'application/json')) {
    json_response(['message' => 'The request must use JSON.'], 415);
}

rate_limit_or_fail(client_ip(), 5, 900);
$raw = file_get_contents('php://input');
if ($raw === false || strlen($raw) > 51200) json_response(['message' => 'The request is too large.'], 413);
$data = json_decode($raw, true);
if (!is_array($data)) json_response(['message' => 'Invalid request data.'], 400);

if (clean_text($data['website'] ?? '', 200) !== '') {
    // Honeypot: silently behave as if accepted, without sending mail.
    json_response(['message' => 'Thank you. Your request has been received.', 'reference' => 'ST-' . date('Ymd') . '-RECEIVED']);
}

$q = [
    'name' => clean_text($data['name'] ?? '', 120),
    'company' => clean_text($data['company'] ?? '', 160),
    'email' => clean_text($data['email'] ?? '', 180),
    'phone' => clean_text($data['phone'] ?? '', 50),
    'cargo' => clean_text($data['cargo'] ?? '', 300),
    'quantity' => clean_text($data['quantity'] ?? '', 100),
    'hazardous' => clean_text($data['hazardous'] ?? '', 20),
    'pickup' => clean_text($data['pickup'] ?? '', 240),
    'destination' => clean_text($data['destination'] ?? '', 240),
    'collectionDate' => clean_text($data['collectionDate'] ?? '', 20),
    'deliveryDate' => clean_text($data['deliveryDate'] ?? '', 20),
    'service' => clean_text($data['service'] ?? '', 120),
    'frequency' => clean_text($data['frequency'] ?? '', 80),
    'details' => clean_text($data['details'] ?? '', 2500),
];

$required = ['name','email','phone','cargo','hazardous','pickup','destination'];
foreach ($required as $field) {
    if ($q[$field] === '') json_response(['message' => 'Please complete all required quotation fields.'], 400);
}
if (!valid_email($q['email'])) json_response(['message' => 'Please enter a valid email address.'], 400);
if (!valid_phone($q['phone'])) json_response(['message' => 'Please enter a valid phone number.'], 400);
if (!in_array($q['hazardous'], ['Yes','No','Not sure'], true)) json_response(['message' => 'Please select the hazardous cargo status.'], 400);
if (empty($data['consent'])) json_response(['message' => 'Please confirm consent before submitting the quotation request.'], 400);

$turnstileToken = clean_text($data['turnstileToken'] ?? '', 3000);
validate_turnstile_or_fail($turnstileToken, client_ip());

$q['reference'] = 'ST-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
$q['createdAt'] = gmdate('Y-m-d\TH:i:s\Z');
$pdf = create_quote_pdf($q);
$mail = email_quote($q, $pdf);
$emailSent = $mail['delivered'] === $mail['total'];

if (!$emailSent) {
    json_response([
        'message' => 'The request was created, but the notification email could not be queued. Please contact the Stellar office directly.',
        'reference' => $q['reference'],
        'pdfGenerated' => true,
        'emailSent' => false,
        'pdfEmailAttached' => false,
        'emailConfigured' => true,
        'emailVerified' => false,
        'emailRecipientCount' => $mail['total'],
        'emailDeliveredCount' => 0,
        'smsSent' => false,
        'smsConfigured' => false,
        'callUrl' => 'tel:+27114529958',
        'emailUrl' => 'mailto:sangi@stellartrans.co.za'
    ], 502);
}

json_response([
    'message' => 'Your quotation request has been sent to the Stellar Transport quotation team.',
    'reference' => $q['reference'],
    'pdfGenerated' => true,
    'pdfUrl' => '',
    'emailSent' => true,
    'pdfEmailAttached' => true,
    'emailConfigured' => true,
    'emailVerified' => true,
    'emailRecipientCount' => $mail['total'],
    'emailDeliveredCount' => $mail['delivered'],
    'smsSent' => false,
    'smsConfigured' => false,
    'smsRecipientCount' => 0,
    'smsDeliveredCount' => 0,
    'callUrl' => 'tel:+27114529958',
    'emailUrl' => 'mailto:sangi@stellartrans.co.za'
]);
