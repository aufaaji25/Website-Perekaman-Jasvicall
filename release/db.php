<?php
declare(strict_types=1);

function respondJson(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getDbConfig(): array {
    // Optional private config file: keep it outside the public web root when possible.
    // For shared hosting without environment variable controls, place db-config.php
    // beside this file and restrict it with the provided .htaccess rule.
    $fileConfig = [];
    $configPath = __DIR__ . '/db-config.php';
    if (is_file($configPath)) {
        $loaded = require $configPath;
        if (is_array($loaded)) {
            $fileConfig = $loaded;
        }
    }
    return [
        'host' => getenv('JASVICALL_DB_HOST') ?: ($fileConfig['host'] ?? '127.0.0.1'),
        'port' => (int) (getenv('JASVICALL_DB_PORT') ?: ($fileConfig['port'] ?? 3306)),
        'user' => getenv('JASVICALL_DB_USER') ?: ($fileConfig['user'] ?? 'root'),
        'pass' => getenv('JASVICALL_DB_PASS') ?: ($fileConfig['pass'] ?? ''),
        'name' => getenv('JASVICALL_DB_NAME') ?: ($fileConfig['name'] ?? 'jasvicall_db'),
    ];
}

function connectJasvicallDb(): array {
    if (!extension_loaded('pdo_mysql')) {
        respondJson(500, ['error' => 'Ekstensi PHP pdo_mysql belum aktif di server Apache.']);
    }

    $cfg = getDbConfig();
    $dsnServer = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $cfg['host'], $cfg['port']);
    $pdo = new PDO($dsnServer, $cfg['user'], $cfg['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    $dbName = $cfg['name'];
    $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `{$dbName}`");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(64) NOT NULL PRIMARY KEY,
            username VARCHAR(64) NOT NULL UNIQUE,
            name VARCHAR(150) NOT NULL,
            email VARCHAR(150) NOT NULL DEFAULT '',
            unit VARCHAR(120) NOT NULL DEFAULT 'Pusat',
            role ENUM('Super Admin', 'Admin', 'Operator', 'Viewer') NOT NULL DEFAULT 'Operator',
            password_hash VARCHAR(255) NOT NULL,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            drive_folder_input TEXT NOT NULL,
            drive_folder_id VARCHAR(128) NOT NULL DEFAULT '',
            drive_folder_name VARCHAR(255) NOT NULL DEFAULT '',
            drive_resource_key VARCHAR(128) NOT NULL DEFAULT '',
            drive_folder_input_2 TEXT NOT NULL,
            drive_folder_id_2 VARCHAR(128) NOT NULL DEFAULT '',
            drive_folder_name_2 VARCHAR(255) NOT NULL DEFAULT '',
            drive_resource_key_2 VARCHAR(128) NOT NULL DEFAULT '',
            drive_folder_input_3 TEXT NOT NULL,
            drive_folder_id_3 VARCHAR(128) NOT NULL DEFAULT '',
            drive_folder_name_3 VARCHAR(255) NOT NULL DEFAULT '',
            drive_resource_key_3 VARCHAR(128) NOT NULL DEFAULT '',
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    // Auto-migrate older users table to support Folder 2 columns
    $colCheck = $pdo->query("SHOW COLUMNS FROM users LIKE 'drive_folder_id_2'")->fetch();
    if (!$colCheck) {
        $pdo->exec("
            ALTER TABLE users
            ADD COLUMN drive_folder_input_2 TEXT NOT NULL AFTER drive_resource_key,
            ADD COLUMN drive_folder_id_2 VARCHAR(128) NOT NULL DEFAULT '' AFTER drive_folder_input_2,
            ADD COLUMN drive_folder_name_2 VARCHAR(255) NOT NULL DEFAULT '' AFTER drive_folder_id_2,
            ADD COLUMN drive_resource_key_2 VARCHAR(128) NOT NULL DEFAULT '' AFTER drive_folder_name_2
        ");
    }
    $colCheck3 = $pdo->query("SHOW COLUMNS FROM users LIKE 'drive_folder_id_3'")->fetch();
    if (!$colCheck3) {
        $pdo->exec("ALTER TABLE users
            ADD COLUMN drive_folder_input_3 TEXT NOT NULL AFTER drive_resource_key_2,
            ADD COLUMN drive_folder_id_3 VARCHAR(128) NOT NULL DEFAULT '' AFTER drive_folder_input_3,
            ADD COLUMN drive_folder_name_3 VARCHAR(255) NOT NULL DEFAULT '' AFTER drive_folder_id_3,
            ADD COLUMN drive_resource_key_3 VARCHAR(128) NOT NULL DEFAULT '' AFTER drive_folder_name_3");
    }

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS drive_settings (
            id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
            mode ENUM('none', 'oauth', 'apikey', 'apps_script') NOT NULL DEFAULT 'none',
            client_id VARCHAR(255) NOT NULL DEFAULT '',
            api_key VARCHAR(255) NOT NULL DEFAULT '',
            apps_script_url TEXT NOT NULL,
            include_subfolders TINYINT(1) NOT NULL DEFAULT 1,
            allowed_extensions TEXT NOT NULL,
            auto_refresh_seconds INT NOT NULL DEFAULT 0,
            organization_name VARCHAR(150) NOT NULL DEFAULT 'LPN YOGYAKARTA',
            app_name VARCHAR(120) NOT NULL DEFAULT 'JASVICALL',
            app_subtitle VARCHAR(120) NOT NULL DEFAULT 'RECORDER',
            storage_limit_gb INT NOT NULL DEFAULT 100,
            use_drive_quota TINYINT(1) NOT NULL DEFAULT 1,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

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
    $downloadDestinationColumn = $pdo->query("SHOW COLUMNS FROM download_history LIKE 'destination_number'")->fetch();
    if (!$downloadDestinationColumn) {
        $pdo->exec("ALTER TABLE download_history ADD COLUMN destination_number VARCHAR(64) NOT NULL DEFAULT '' AFTER file_name");
    }

    // Move the former shared refresh/storage values into each user's settings.
    $userRefreshColumn = $pdo->query("SHOW COLUMNS FROM users LIKE 'auto_refresh_seconds'")->fetch();
    if (!$userRefreshColumn) {
        $legacy = $pdo->query('SELECT auto_refresh_seconds, storage_limit_gb, use_drive_quota FROM drive_settings WHERE id = 1 LIMIT 1')->fetch();
        $pdo->exec("ALTER TABLE users
            ADD COLUMN auto_refresh_seconds INT NOT NULL DEFAULT 0,
            ADD COLUMN storage_limit_gb INT NOT NULL DEFAULT 100,
            ADD COLUMN use_drive_quota TINYINT(1) NOT NULL DEFAULT 1");
        if ($legacy) {
            $migrate = $pdo->prepare('UPDATE users SET auto_refresh_seconds = :refresh, storage_limit_gb = :capacity, use_drive_quota = :drive_quota');
            $migrate->execute([
                ':refresh' => max(0, (int) $legacy['auto_refresh_seconds']),
                ':capacity' => max(1, (int) $legacy['storage_limit_gb']),
                ':drive_quota' => (int) $legacy['use_drive_quota'] === 1 ? 1 : 0,
            ]);
        }
    }

    return ['pdo' => $pdo, 'dbName' => $dbName];
}
