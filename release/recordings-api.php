<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
require_once __DIR__ . '/db.php';

function respond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function trashState(PDO $pdo): array {
    $rows = $pdo->query('SELECT * FROM recording_trash ORDER BY deleted_at DESC')->fetchAll();
    $items = [];
    $hiddenKeys = [];
    foreach ($rows as $row) {
        $key = (string) $row['trash_key'];
        $hiddenKeys[] = $key;
        if ((int) $row['is_purged'] === 1) continue;
        $metadata = json_decode((string) $row['metadata'], true);
        $items[] = [
            'trashKey' => $key,
            'recordingId' => (string) $row['recording_id'],
            'folderId' => (string) $row['folder_id'],
            'metadata' => is_array($metadata) ? $metadata : null,
            'ownerUserId' => (string) $row['owner_user_id'],
            'ownerName' => (string) $row['owner_name'],
            'deletedByUserId' => (string) $row['deleted_by_user_id'],
            'deletedByName' => (string) $row['deleted_by_name'],
            'deletedAt' => (string) $row['deleted_at'],
            'isPurged' => false,
        ];
    }
    return ['items' => $items, 'hiddenKeys' => $hiddenKeys];
}

try {
    $connection = connectJasvicallDb();
    /** @var PDO $pdo */
    $pdo = $connection['pdo'];
    $pdo->exec("CREATE TABLE IF NOT EXISTS recording_trash (
        trash_key VARCHAR(512) NOT NULL PRIMARY KEY,
        recording_id VARCHAR(255) NOT NULL,
        folder_id VARCHAR(255) NOT NULL,
        metadata LONGTEXT NOT NULL,
        owner_user_id VARCHAR(64) NOT NULL DEFAULT '',
        owner_name VARCHAR(150) NOT NULL DEFAULT '',
        deleted_by_user_id VARCHAR(64) NOT NULL DEFAULT '',
        deleted_by_name VARCHAR(150) NOT NULL DEFAULT '',
        deleted_at DATETIME NOT NULL,
        is_purged TINYINT(1) NOT NULL DEFAULT 0,
        INDEX idx_recording_trash_deleted_at (deleted_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
} catch (Throwable $e) {
    respond(500, ['error' => 'Gagal menghubungkan database.']);
}

$action = (string) ($_GET['action'] ?? 'list');
$body = json_decode((string) file_get_contents('php://input'), true);
$body = is_array($body) ? $body : [];

if ($action === 'list') {
    respond(200, trashState($pdo));
}

if ($action === 'trash') {
    $incoming = $body['items'] ?? [];
    if (!is_array($incoming)) respond(400, ['error' => 'Daftar rekaman tidak valid.']);
    $stmt = $pdo->prepare("INSERT INTO recording_trash (
        trash_key, recording_id, folder_id, metadata, owner_user_id, owner_name,
        deleted_by_user_id, deleted_by_name, deleted_at, is_purged
    ) VALUES (
        :trash_key, :recording_id, :folder_id, :metadata, :owner_user_id, :owner_name,
        :deleted_by_user_id, :deleted_by_name, :deleted_at, 0
    ) ON DUPLICATE KEY UPDATE
        metadata = VALUES(metadata), deleted_by_user_id = VALUES(deleted_by_user_id),
        deleted_by_name = VALUES(deleted_by_name), deleted_at = VALUES(deleted_at), is_purged = 0");
    foreach ($incoming as $entry) {
        if (!is_array($entry) || !is_array($entry['metadata'] ?? null)) continue;
        $recordingId = trim((string) ($entry['recordingId'] ?? ''));
        $folderId = trim((string) ($entry['folderId'] ?? ''));
        if ($recordingId === '' || $folderId === '') continue;
        $key = $folderId . '::' . $recordingId;
        $metadata = json_encode($entry['metadata'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($metadata === false) continue;
        $dt = strtotime((string) ($entry['deletedAt'] ?? '')) ?: time();
        $stmt->execute([
            ':trash_key' => $key,
            ':recording_id' => $recordingId,
            ':folder_id' => $folderId,
            ':metadata' => $metadata,
            ':owner_user_id' => trim((string) ($entry['ownerUserId'] ?? '')),
            ':owner_name' => substr(trim((string) ($entry['ownerName'] ?? '')), 0, 150),
            ':deleted_by_user_id' => trim((string) ($entry['deletedByUserId'] ?? '')),
            ':deleted_by_name' => substr(trim((string) ($entry['deletedByName'] ?? '')), 0, 150),
            ':deleted_at' => date('Y-m-d H:i:s', $dt),
        ]);
    }
    respond(200, trashState($pdo));
}

if ($action === 'restore' || $action === 'purge') {
    $keys = array_values(array_unique(array_filter(
        array_map('strval', is_array($body['keys'] ?? null) ? $body['keys'] : []),
        static fn(string $key): bool => $key !== '' && strlen($key) <= 512
    )));
    if ($keys) {
        $placeholders = implode(',', array_fill(0, count($keys), '?'));
        if ($action === 'restore') {
            $stmt = $pdo->prepare("DELETE FROM recording_trash WHERE trash_key IN ($placeholders)");
        } else {
            $stmt = $pdo->prepare("UPDATE recording_trash SET metadata = '{}', is_purged = 1 WHERE trash_key IN ($placeholders)");
        }
        $stmt->execute($keys);
    }
    respond(200, trashState($pdo));
}

respond(400, ['error' => 'Aksi tidak dikenal.']);
