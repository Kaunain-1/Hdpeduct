<?php
declare(strict_types=1);

/**
 * Catalogue image upload endpoint for Hostinger file storage.
 *
 * The browser sends a resized WebP as the raw request body. The file is saved
 * under /catalogue-images and only the URL reference is returned, so Supabase
 * continues to store references rather than image bytes.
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

function hdpeduct_header(string $name): string
{
  $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
  if (isset($_SERVER[$key])) return (string) $_SERVER[$key];
  if ($name === 'Authorization' && isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    return (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
  }
  if (function_exists('getallheaders')) {
    foreach (getallheaders() as $headerName => $value) {
      if (strcasecmp($headerName, $name) === 0) return (string) $value;
    }
  }
  return '';
}

function hdpeduct_extension(string $bytes): ?string
{
  if (substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP') return '.webp';
  if (substr($bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return '.png';
  if (substr($bytes, 0, 3) === "\xFF\xD8\xFF") return '.jpg';

  // Fallback for valid images whose signature was not matched above.
  if (function_exists('getimagesizefromstring')) {
    $info = @getimagesizefromstring($bytes);
    $mime = is_array($info) ? strtolower((string) ($info['mime'] ?? '')) : '';
    if ($mime === 'image/webp') return '.webp';
    if ($mime === 'image/png') return '.png';
    if ($mime === 'image/jpeg') return '.jpg';
  }
  return null;
}

function hdpeduct_verify_admin(array $config): ?string
{
  $supabaseUrl = trim((string) ($config['supabase_url'] ?? ''));
  $supabaseKey = trim((string) ($config['supabase_publishable_key'] ?? ''));
  if ($supabaseUrl === '' || $supabaseKey === '') return null;

  $auth = hdpeduct_header('Authorization');
  if (!preg_match('/^Bearer\s+(.+)$/i', $auth, $matches)) {
    return 'Sign in as an administrator before uploading.';
  }

  $endpoint = rtrim($supabaseUrl, '/') . '/auth/v1/user';
  $headers = [
    'apikey: ' . $supabaseKey,
    'Authorization: ' . $auth,
    'Accept: application/json',
  ];

  $body = '';
  if (function_exists('curl_init')) {
    $ch = curl_init($endpoint);
    curl_setopt_array($ch, [
      CURLOPT_RETURNTRANSFER => true,
      CURLOPT_TIMEOUT => 12,
      CURLOPT_HTTPHEADER => $headers,
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false || $status < 200 || $status >= 300) {
      return 'Your admin session is invalid or expired.';
    }
  } else {
    $context = stream_context_create(['http' => [
      'header' => implode("\r\n", $headers) . "\r\n",
      'timeout' => 12,
      'ignore_errors' => true,
    ]]);
    $body = @file_get_contents($endpoint, false, $context);
    if ($body === false) return 'Unable to verify your admin session.';
  }

  $user = json_decode($body, true);
  $email = strtolower((string) ($user['email'] ?? ''));
  $allowed = array_map('strtolower', (array) ($config['allowed_admin_emails'] ?? []));
  if ($email === '' || !in_array($email, $allowed, true)) {
    return 'This account is not authorized to upload catalogue images.';
  }
  return null;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  hdpeduct_json(405, ['error' => 'POST required.']);
}

$config = require __DIR__ . '/catalogue-config.php';
$authError = hdpeduct_verify_admin($config);
if ($authError !== null) hdpeduct_json(401, ['error' => $authError]);

$maxBytes = (int) ($config['max_upload_bytes'] ?? 8 * 1024 * 1024);
$declaredLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($declaredLength > $maxBytes + 1024) {
  hdpeduct_json(413, ['error' => 'Image is too large (maximum 8 MB).']);
}

$raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
if ($raw === false || strlen($raw) < 32 || strlen($raw) > $maxBytes) {
  hdpeduct_json(400, ['error' => 'Empty or oversized upload. Maximum size is 8 MB.']);
}

$extension = hdpeduct_extension($raw);
if ($extension === null) hdpeduct_json(415, ['error' => 'Only WebP, PNG and JPEG images are accepted.']);

$contentType = strtolower(strtok((string) ($_SERVER['CONTENT_TYPE'] ?? $_SERVER['HTTP_CONTENT_TYPE'] ?? ''), ';'));
$expected = ['.webp' => 'image/webp', '.png' => 'image/png', '.jpg' => 'image/jpeg'];
$aliases = ['image/jpg' => 'image/jpeg'];
$normalizedType = $aliases[$contentType] ?? $contentType;
if ($normalizedType !== '' && isset($expected[$extension]) && $normalizedType !== $expected[$extension]) {
  hdpeduct_json(415, ['error' => 'File content does not match the upload type.']);
}

$originalName = hdpeduct_header('X-File-Name') ?: 'catalogue-image';
$base = strtolower(pathinfo($originalName, PATHINFO_FILENAME));
$base = trim((string) preg_replace('/[^a-z0-9]+/', '-', $base), '-');
if ($base === '') $base = 'catalogue-image';
if (strlen($base) > 28) $base = substr($base, 0, 28);

$directory = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'catalogue-images';
if (!is_dir($directory) && !mkdir($directory, 0755, true)) {
  hdpeduct_json(500, ['error' => 'Could not create the image storage folder.']);
}
if (!is_writable($directory)) {
  hdpeduct_json(500, ['error' => 'Image storage folder is not writable.']);
}

$filename = $base . '-' . time() . '-' . bin2hex(random_bytes(4)) . $extension;
$path = $directory . DIRECTORY_SEPARATOR . $filename;
if (file_put_contents($path, $raw) === false) {
  hdpeduct_json(500, ['error' => 'Could not save the uploaded image.']);
}
@chmod($path, 0644);

hdpeduct_json(200, [
  'url' => '/catalogue-images/' . $filename,
  'name' => $filename,
  'size' => strlen($raw),
]);
