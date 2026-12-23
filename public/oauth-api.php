<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth-session.php';
startJasvicallSession();

function oauthRespond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $connection = connectJasvicallDb();
    /** @var PDO $pdo */
    $pdo = $connection['pdo'];
    $pdo->exec("CREATE TABLE IF NOT EXISTS google_oauth_tokens (
        user_id VARCHAR(64) NOT NULL PRIMARY KEY,
        refresh_token_cipher LONGTEXT NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS google_oauth_config (
        id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
        client_secret TEXT NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
} catch (Throwable $e) {
    oauthRespond(500, ['error' => 'Koneksi database OAuth gagal.']);
}

$action = (string) ($_GET['action'] ?? 'exchange_code');
$body = json_decode((string) file_get_contents('php://input'), true);
$body = is_array($body) ? $body : [];
if ($action === 'save_secret') $body = $_POST;

if (!in_array($action, ['exchange_code', 'refresh', 'disconnect', 'save_secret'], true)) {
    oauthRespond(400, ['error' => 'Aksi OAuth tidak dikenal.']);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    oauthRespond(405, ['error' => 'Gunakan metode POST.']);
}
if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest') {
    oauthRespond(403, ['error' => 'Permintaan OAuth ditolak.']);
}
$origin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
$requestOrigin = trim((string) ($body['origin'] ?? $body['redirectUri'] ?? ''));
if ($origin === '' || $requestOrigin !== $origin || $origin === 'null') {
    oauthRespond(403, ['error' => 'Origin OAuth tidak cocok dengan halaman aplikasi.']);
}

$user = requireSuperAdminSession($pdo);
if (trim((string) ($body['activeUserId'] ?? '')) !== (string) $user['id']) {
    oauthRespond(403, ['error' => 'Sesi Super Admin tidak cocok dengan akun aplikasi yang aktif. Login ulang sebagai Super Admin.']);
}

if ($action === 'save_secret') {
    $secret = trim((string) ($body['clientSecret'] ?? ''));
    $configuredClientId = (string) ($pdo->query('SELECT client_id FROM drive_settings WHERE id = 1 LIMIT 1')->fetchColumn() ?: '');
    if ($secret === '' || strlen($secret) > 4096 || $configuredClientId === '') {
        oauthRespond(400, ['error' => 'Isi Client Secret yang valid dan pastikan Client ID sudah disimpan.']);
    }
    $save = $pdo->prepare('INSERT INTO google_oauth_config (id, client_secret) VALUES (1, :secret) ON DUPLICATE KEY UPDATE client_secret = VALUES(client_secret)');
    $save->execute([':secret' => $secret]);
    oauthRespond(200, ['saved' => true]);
}

$clientId = (string) ($pdo->query('SELECT client_id FROM drive_settings WHERE id = 1 LIMIT 1')->fetchColumn() ?: '');
$clientSecret = trim((string) getenv('JASVICALL_GOOGLE_CLIENT_SECRET'));
if ($clientSecret === '') {
    $clientSecret = trim((string) ($pdo->query('SELECT client_secret FROM google_oauth_config WHERE id = 1 LIMIT 1')->fetchColumn() ?: ''));
}
if ($clientId === '' || $clientSecret === '') {
    oauthRespond(503, ['error' => 'OAuth belum dikonfigurasi di server. Isi Client ID di Pengaturan OAuth dan atur JASVICALL_GOOGLE_CLIENT_SECRET pada environment Apache.']);
}

if (!function_exists('curl_init')) {
    oauthRespond(500, ['error' => 'Ekstensi PHP cURL diperlukan untuk pertukaran OAuth di server.']);
}

function oauthEncryptionKey(string $clientId, string $clientSecret): string {
    return hash('sha256', "jasvicall-google-refresh-v1\0{$clientId}\0{$clientSecret}", true);
}

function encryptRefreshToken(string $token, string $clientId, string $clientSecret): string {
    $iv = random_bytes(12);
    $tag = '';
    $cipher = openssl_encrypt(
        $token,
        'aes-256-gcm',
        oauthEncryptionKey($clientId, $clientSecret),
        OPENSSL_RAW_DATA,
        $iv,
        $tag,
        'jasvicall-google-refresh-v1',
        16
    );
    if (!is_string($cipher)) {
        oauthRespond(500, ['error' => 'Gagal mengamankan refresh token di server.']);
    }
    return base64_encode($iv . $tag . $cipher);
}

function decryptRefreshToken(string $encoded, string $clientId, string $clientSecret): ?string {
    $raw = base64_decode($encoded, true);
    if (!is_string($raw) || strlen($raw) < 29) return null;
    $plain = openssl_decrypt(
        substr($raw, 28),
        'aes-256-gcm',
        oauthEncryptionKey($clientId, $clientSecret),
        OPENSSL_RAW_DATA,
        substr($raw, 0, 12),
        substr($raw, 12, 16),
        'jasvicall-google-refresh-v1'
    );
    return is_string($plain) ? $plain : null;
}

function googleTokenRequest(array $fields): array {
    $curl = curl_init('https://oauth2.googleapis.com/token');
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query($fields),
        CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 20,
    ]);
    $responseBody = curl_exec($curl);
    $curlError = curl_error($curl);
    $httpStatus = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    if (!is_string($responseBody)) {
        error_log('Google OAuth token transport error: ' . $curlError);
        oauthRespond(502, ['error' => 'Server gagal menghubungi Google OAuth.']);
    }
    $payload = json_decode($responseBody, true);
    if (!is_array($payload)) {
        oauthRespond(502, ['error' => 'Respons token Google tidak valid.']);
    }
    if ($httpStatus < 200 || $httpStatus >= 300) {
        return ['status' => $httpStatus, 'payload' => $payload];
    }
    return ['status' => $httpStatus, 'payload' => $payload];
}

if ($action === 'refresh') {
    $stmt = $pdo->prepare('SELECT refresh_token_cipher FROM google_oauth_tokens WHERE user_id = :user_id LIMIT 1');
    $stmt->execute([':user_id' => $user['id']]);
    $cipher = $stmt->fetchColumn();
    if (!is_string($cipher) || $cipher === '') {
        oauthRespond(404, ['error' => 'Token OAuth belum tersimpan. Hubungkan ulang Google Drive sebagai Super Admin.']);
    }
    $refreshToken = decryptRefreshToken($cipher, $clientId, $clientSecret);
    if (!$refreshToken) {
        oauthRespond(500, ['error' => 'Refresh token tidak dapat dibuka. Periksa Client Secret server lalu hubungkan ulang OAuth.']);
    }
    $result = googleTokenRequest([
        'client_id' => $clientId,
        'client_secret' => $clientSecret,
        'refresh_token' => $refreshToken,
        'grant_type' => 'refresh_token',
    ]);
    if ($result['status'] < 200 || $result['status'] >= 300 || empty($result['payload']['access_token'])) {
        if (($result['payload']['error'] ?? '') === 'invalid_grant') {
            $pdo->prepare('DELETE FROM google_oauth_tokens WHERE user_id = :user_id')->execute([':user_id' => $user['id']]);
        }
        oauthRespond(401, ['error' => (string) ($result['payload']['error_description'] ?? 'Refresh token Google tidak berlaku. Hubungkan ulang OAuth.')]);
    }
    oauthRespond(200, [
        'accessToken' => (string) $result['payload']['access_token'],
        'expiresIn' => max(60, (int) ($result['payload']['expires_in'] ?? 3600)),
    ]);
}

if ($action === 'disconnect') {
    $stmt = $pdo->prepare('SELECT refresh_token_cipher FROM google_oauth_tokens WHERE user_id = :user_id LIMIT 1');
    $stmt->execute([':user_id' => $user['id']]);
    $cipher = $stmt->fetchColumn();
    if (is_string($cipher) && $cipher !== '') {
        $refreshToken = decryptRefreshToken($cipher, $clientId, $clientSecret);
        if ($refreshToken) {
            $curl = curl_init('https://oauth2.googleapis.com/revoke');
            curl_setopt_array($curl, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => http_build_query(['token' => $refreshToken]),
                CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CONNECTTIMEOUT => 10,
                CURLOPT_TIMEOUT => 20,
            ]);
            curl_exec($curl);
            curl_close($curl);
        }
    }
    $pdo->prepare('DELETE FROM google_oauth_tokens WHERE user_id = :user_id')->execute([':user_id' => $user['id']]);
    oauthRespond(200, ['disconnected' => true]);
}

$redirectUri = trim((string) ($body['redirectUri'] ?? ''));
$code = trim((string) ($body['code'] ?? ''));
if ($redirectUri !== $origin || $code === '' || strlen($code) > 4096) {
    oauthRespond(400, ['error' => 'Authorization code atau redirect URI tidak valid.']);
}

$result = googleTokenRequest([
    'code' => $code,
    'client_id' => $clientId,
    'client_secret' => $clientSecret,
    'redirect_uri' => $redirectUri,
    'grant_type' => 'authorization_code',
]);
$tokenResponse = $result['payload'];
if ($result['status'] < 200 || $result['status'] >= 300 || empty($tokenResponse['access_token'])) {
    $description = (string) ($tokenResponse['error_description'] ?? $tokenResponse['error'] ?? '');
    oauthRespond(401, ['error' => $description !== ''
        ? 'Google menolak pertukaran OAuth: ' . $description
        : 'Google menolak authorization code. Periksa Client ID, Client Secret, dan origin/redirect URI OAuth.']);
}

if (!empty($tokenResponse['refresh_token'])) {
    $save = $pdo->prepare("INSERT INTO google_oauth_tokens (user_id, refresh_token_cipher)
        VALUES (:user_id, :token)
        ON DUPLICATE KEY UPDATE refresh_token_cipher = VALUES(refresh_token_cipher)");
    $save->execute([
        ':user_id' => $user['id'],
        ':token' => encryptRefreshToken((string) $tokenResponse['refresh_token'], $clientId, $clientSecret),
    ]);
}

oauthRespond(200, [
    'accessToken' => (string) $tokenResponse['access_token'],
    'expiresIn' => max(60, (int) ($tokenResponse['expires_in'] ?? 3600)),
]);
