<?php
declare(strict_types=1);

/**
 * Contact form endpoint for PHP-capable hosting (Hostinger).
 *
 * The browser sends the inquiry as JSON with name, email, subject,
 * message, product (optional) and page (optional). The endpoint sends
 * the mail to the Hostinger mailbox address (default
 * info@hdpeducts.com) using authenticated SMTP when credentials are
 * available, so the envelope sender matches the From address (SPF/DKIM
 * aligned) and the mailbox forwarder to the owner's Gmail succeeds.
 * When no SMTP credentials are configured it falls back to PHP mail().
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

function hdpeduct_smtp_read($socket): ?array
{
  $lines = [];
  while (($line = fgets($socket, 1024)) !== false) {
    $lines[] = rtrim($line, "\r\n");
    if (strlen($line) >= 4 && $line[3] === ' ') {
      return ['code' => (int) substr($line, 0, 3), 'lines' => $lines];
    }
  }
  return null;
}

function hdpeduct_smtp_command($socket, string $command, int $expected): bool
{
  fwrite($socket, $command . "\r\n");
  $response = hdpeduct_smtp_read($socket);
  return $response !== null && $response['code'] === $expected;
}

function hdpeduct_smtp_send(array $smtp, string $from, string $to, string $replyTo, string $subject, string $body): bool
{
  $host = (string) ($smtp['host'] ?? '');
  $port = (int) ($smtp['port'] ?? 465);
  $user = (string) ($smtp['username'] ?? '');
  $pass = (string) ($smtp['password'] ?? '');
  if ($host === '' || $user === '' || $pass === '') {
    return false;
  }

  $socket = @fsockopen('ssl://' . $host, $port, $errno, $errstr, 15);
  if ($socket === false) {
    return false;
  }
  stream_set_timeout($socket, 15);

  $greeting = hdpeduct_smtp_read($socket);
  if ($greeting === null || $greeting['code'] !== 220) {
    fclose($socket);
    return false;
  }

  fwrite($socket, "EHLO hdpeducts.com\r\n");
  $ehlo = hdpeduct_smtp_read($socket);
  if ($ehlo === null || $ehlo['code'] !== 250) {
    fclose($socket);
    return false;
  }
  $capabilities = strtoupper(implode("\n", $ehlo['lines']));

  $authed = false;
  if (strpos($capabilities, 'AUTH LOGIN') !== false) {
    $authed = hdpeduct_smtp_command($socket, 'AUTH LOGIN', 334)
      && hdpeduct_smtp_command($socket, base64_encode($user), 334)
      && hdpeduct_smtp_command($socket, base64_encode($pass), 235);
  } elseif (strpos($capabilities, 'AUTH PLAIN') !== false) {
    $authed = hdpeduct_smtp_command(
      $socket,
      'AUTH PLAIN ' . base64_encode("\0" . $user . "\0" . $pass),
      235
    );
  }
  if (!$authed) {
    fclose($socket);
    return false;
  }

  if (!hdpeduct_smtp_command($socket, 'MAIL FROM:<' . $from . '>', 250)
    || !hdpeduct_smtp_command($socket, 'RCPT TO:<' . $to . '>', 250)
    || !hdpeduct_smtp_command($socket, 'DATA', 354)) {
    fclose($socket);
    return false;
  }

  $headers = [
    'Date: ' . date('r'),
    'Message-ID: <' . bin2hex(random_bytes(12)) . '@hdpeducts.com>',
    'From: Hdpeduct <' . $from . '>',
    'To: <' . $to . '>',
    'Reply-To: ' . $replyTo,
    'Subject: ' . $subject,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: quoted-printable',
  ];
  $rawBody = str_replace("\r\n", "\n", $body);
  $rawBody = str_replace("\n", "\r\n", $rawBody);
  $message = implode("\r\n", $headers) . "\r\n\r\n" . quoted_printable_encode($rawBody) . "\r\n";
  $message = str_replace("\r\n.", "\r\n..", $message);

  fwrite($socket, $message . ".\r\n");
  $sent = hdpeduct_smtp_read($socket);
  fwrite($socket, "QUIT\r\n");
  fclose($socket);

  return $sent !== null && $sent['code'] === 250;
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

$name = trim(preg_replace('/[\r\n]+/', ' ', (string) ($data['name'] ?? '')));
$email = trim((string) ($data['email'] ?? ''));
$subject = trim(preg_replace('/[\r\n]+/', ' ', (string) ($data['subject'] ?? '')));
$message = trim((string) ($data['message'] ?? ''));
$product = trim(preg_replace('/[\r\n]+/', ' ', (string) ($data['product'] ?? '')));
$page = trim(preg_replace('/[\r\n]+/', ' ', (string) ($data['page'] ?? '')));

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

$smtp = null;
$smtpHost = getenv('CONTACT_SMTP_HOST') ?: '';
$smtpUser = getenv('CONTACT_SMTP_USER') ?: '';
$smtpPass = getenv('CONTACT_SMTP_PASS') ?: '';
if ($smtpHost !== '' && $smtpUser !== '' && $smtpPass !== '') {
  $smtp = [
    'host' => $smtpHost,
    'port' => (int) (getenv('CONTACT_SMTP_PORT') ?: 465),
    'username' => $smtpUser,
    'password' => $smtpPass,
  ];
} else {
  $configPath = getenv('CONTACT_SMTP_CONFIG') ?: dirname(__DIR__, 2) . '/contact-smtp-config.php';
  if (is_file($configPath)) {
    $loaded = include $configPath;
    if (is_array($loaded)) {
      $smtp = $loaded;
    }
  }
}

if (is_array($smtp)) {
  $sent = hdpeduct_smtp_send($smtp, $fromAddress, $recipient, $email, $subject, $body);
} elseif (function_exists('mail')) {
  $headers = [
    'From: Hdpeduct <' . $fromAddress . '>',
    'Reply-To: ' . $email,
    'Content-Type: text/plain; charset=utf-8',
  ];
  $sent = mail($recipient, $subject, $body, implode("\r\n", $headers));
} else {
  $sent = false;
}

if ($sent !== true) {
  hdpeduct_json(500, ['error' => 'Could not send the inquiry.']);
}

hdpeduct_json(200, ['ok' => true]);
