<?php
declare(strict_types=1);

/**
 * Contact form endpoint for PHP-capable hosting (Hostinger).
 *
 * The browser sends the inquiry as JSON with name, email, subject,
 * message, product (optional) and page (optional). The endpoint sends
 * the mail to the Hostinger mailbox address (default
 * info@hdpeducts.com) using PHP's mail(). The mailbox is set up to
 * forward the mail to the owner's address while keeping a copy.
 */

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function hdpeduct_json(int $status, array $payload)
{
  http_response_code($status);
  echo json_encode($payload, JSON_UNESCAPED_SLASHES);
  exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  hdpeduct_json(405, ['error' => 'POST required.']);
}

$raw = file_get_contents('php://input');
if ($raw === false || $raw === '') {
  hdpeduct_json(400, ['error' => 'Empty request body.']);
}

$data = json_decode($raw, true);
if (!is_array($data)) {
  hdpeduct_json(400, ['error' => 'Invalid JSON body.']);
}

$name = trim((string) ($data['name'] ?? ''));
$email = trim((string) ($data['email'] ?? ''));
$subject = trim((string) ($data['subject'] ?? ''));
$message = trim((string) ($data['message'] ?? ''));
$product = trim((string) ($data['product'] ?? ''));
$page = trim((string) ($data['page'] ?? ''));

if ($name === '' || $email === '' || $subject === '' || $message === '') {
  hdpeduct_json(400, ['error' => 'Name, email, subject and message are required.']);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
  hdpeduct_json(400, ['error' => 'A valid email is required.']);
}
if (strlen($name) > 100 || strlen($email) > 254 || strlen($subject) > 300 || strlen($message) > 10000) {
  hdpeduct_json(400, ['error' => 'Input too long.']);
}

$recipient = trim((string) (getenv('CONTACT_RECIPIENT') ?: 'info@hdpeducts.com'));
$fromAddress = trim((string) (getenv('CONTACT_FROM') ?: 'info@hdpeducts.com'));
if ($recipient === '') {
  hdpeduct_json(500, ['error' => 'Contact recipient is not configured.']);
}

$lines = [
  $message,
  '',
  '----'
];
if ($product !== '') {
  $lines[] = "Product: {$product}";
}
if ($page !== '') {
  $lines[] = "Page: {$page}";
}
$lines[] = "Sender: {$name}";
$lines[] = "Reply-to: {$email}";
$body = implode("\n", $lines) . "\n";

$headers = [
  'From: Hdpeduct <' . $fromAddress . '>',
  'To: ' . $recipient,
  'Reply-To: ' . $email,
  'Content-Type: text/plain; charset=utf-8',
];

if (!function_exists('mail')) {
  hdpeduct_json(500, ['error' => 'PHP mail support is unavailable.']);
}

$sent = mail($recipient, $subject, $body, implode("\r\n", $headers));
if ($sent !== true) {
  hdpeduct_json(500, ['error' => 'Could not send the inquiry.']);
}

hdpeduct_json(200, ['ok' => true]);
