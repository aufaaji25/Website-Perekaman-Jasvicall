<?php
declare(strict_types=1);

function startJasvicallSession(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    ini_set('session.use_strict_mode', '1');
    session_name('JASVICALLSESSID');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function clearJasvicallSession(): void {
    startJasvicallSession();
    $_SESSION = [];
    session_regenerate_id(true);
}

function authRespondJson(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function requireSuperAdminSession(PDO $pdo): array {
    startJasvicallSession();
    $userId = trim((string) ($_SESSION['jasvicall_user_id'] ?? ''));
    if ($userId === '') {
        authRespondJson(401, ['error' => 'Login Super Admin diperlukan untuk OAuth.']);
    }
    $stmt = $pdo->prepare('SELECT id, username, name, role, is_active FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $userId]);
    $user = $stmt->fetch();
    if (!$user || (int) $user['is_active'] !== 1 || $user['role'] !== 'Super Admin') {
        clearJasvicallSession();
        authRespondJson(403, ['error' => 'Hanya akun Super Admin aktif yang dapat menggunakan OAuth.']);
    }
    return $user;
}
