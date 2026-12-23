<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth-session.php';
startJasvicallSession();

function downloadHistoryRespond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest') {
    downloadHistoryRespond(403, ['error' => 'Permintaan ditolak.']);
}

try {
    $connection = connectJasvicallDb();
    /** @var PDO $pdo */
    $pdo = $connection['pdo'];
    $pdo->exec("CREATE TABLE IF NOT EXISTS download_history (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        file_id VARCHAR(255) NOT NULL,
        file_name VARCHAR(1024) NOT NULL,
        destination_number VARCHAR(64) NOT NULL DEFAULT '',
        folder_name VARCHAR(255) NOT NULL DEFAULT '',
        file_format VARCHAR(32) NOT NULL DEFAULT '',
        downloaded_by_user_id VARCHAR(64) NOT NULL,
        downloaded_by_name VARCHAR(150) NOT NULL,
        downloaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_download_history_date (downloaded_at),
        INDEX idx_download_history_user (downloaded_by_user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $destinationColumn = $pdo->query("SHOW COLUMNS FROM download_history LIKE 'destination_number'")->fetch();
    if (!$destinationColumn) {
        $pdo->exec("ALTER TABLE download_history ADD COLUMN destination_number VARCHAR(64) NOT NULL DEFAULT '' AFTER file_name");
    }
} catch (Throwable $e) {
    downloadHistoryRespond(500, ['error' => 'Koneksi database riwayat unduh gagal.']);
}

$action = (string) ($_GET['action'] ?? 'list');
if ($action === 'delete') {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') downloadHistoryRespond(405, ['error' => 'Gunakan metode POST.']);
    requireSuperAdminSession($pdo);
    $body = json_decode((string) file_get_contents('php://input'), true);
    $ids = is_array($body) && is_array($body['ids'] ?? null)
        ? array_values(array_unique(array_filter(array_map('intval', $body['ids']), static fn(int $id): bool => $id > 0)))
        : [];
    if (!$ids) downloadHistoryRespond(400, ['error' => 'Pilih setidaknya satu riwayat untuk dihapus.']);
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $delete = $pdo->prepare("DELETE FROM download_history WHERE id IN ({$placeholders})");
    $delete->execute($ids);
    downloadHistoryRespond(200, ['deleted' => $delete->rowCount()]);
}

if ($action === 'record') {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        downloadHistoryRespond(405, ['error' => 'Gunakan metode POST.']);
    }
    $userId = trim((string) ($_SESSION['jasvicall_user_id'] ?? ''));
    if ($userId === '') downloadHistoryRespond(401, ['error' => 'Login kembali untuk mencatat unduhan.']);
    $body = json_decode((string) file_get_contents('php://input'), true);
    $body = is_array($body) ? $body : [];
    $activeUserId = trim((string) ($body['userId'] ?? $userId));
    $authStmt = $pdo->prepare('SELECT is_active FROM users WHERE id = :id LIMIT 1');
    $authStmt->execute([':id' => $userId]);
    $sessionUser = $authStmt->fetch();
    if (!$sessionUser || (int) $sessionUser['is_active'] !== 1) downloadHistoryRespond(403, ['error' => 'Akun login tidak aktif.']);
    $userStmt = $pdo->prepare('SELECT name, is_active FROM users WHERE id = :id LIMIT 1');
    $userStmt->execute([':id' => $activeUserId]);
    $user = $userStmt->fetch();
    if (!$user || (int) $user['is_active'] !== 1) downloadHistoryRespond(403, ['error' => 'Akun pengguna aktif tidak ditemukan.']);
    $fileId = trim((string) ($body['fileId'] ?? ''));
    $fileName = trim((string) ($body['fileName'] ?? ''));
    if ($fileId === '' || $fileName === '' || strlen($fileId) > 255 || strlen($fileName) > 1024) {
        downloadHistoryRespond(400, ['error' => 'Data file unduhan tidak valid.']);
    }
    $insert = $pdo->prepare('INSERT INTO download_history (file_id, file_name, destination_number, folder_name, file_format, downloaded_by_user_id, downloaded_by_name) VALUES (:file_id, :file_name, :destination_number, :folder_name, :file_format, :user_id, :user_name)');
    $insert->execute([
        ':file_id' => $fileId,
        ':file_name' => $fileName,
        ':destination_number' => substr(trim((string) ($body['destinationNumber'] ?? '')), 0, 64),
        ':folder_name' => substr(trim((string) ($body['folderName'] ?? '')), 0, 255),
        ':file_format' => substr(trim((string) ($body['format'] ?? '')), 0, 32),
        ':user_id' => $activeUserId,
        ':user_name' => (string) $user['name'],
    ]);
    downloadHistoryRespond(201, ['recorded' => true]);
}

if ($action === 'list') {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') downloadHistoryRespond(405, ['error' => 'Gunakan metode GET.']);
    requireSuperAdminSession($pdo);
    $stmt = $pdo->query('SELECT id, file_id, file_name, destination_number, folder_name, file_format, downloaded_by_name, downloaded_at FROM download_history ORDER BY downloaded_at DESC, id DESC LIMIT 1000');
    $items = array_map(static fn(array $row): array => [
        'id' => (int) $row['id'],
        'fileId' => (string) $row['file_id'],
        'fileName' => (string) $row['file_name'],
        'destinationNumber' => (string) $row['destination_number'],
        'folderName' => (string) $row['folder_name'],
        'format' => (string) $row['file_format'],
        'downloadedBy' => (string) $row['downloaded_by_name'],
        'downloadedAt' => date('c', strtotime((string) $row['downloaded_at']) ?: time()),
    ], $stmt->fetchAll());
    downloadHistoryRespond(200, ['items' => $items]);
}

downloadHistoryRespond(400, ['error' => 'Aksi riwayat unduh tidak dikenal.']);
