<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth-session.php';
startJasvicallSession();

function getDefaultExtensions(): array {
    return ['.mp3', '.wav', '.m4a', '.mp4a', '.mp4', '.ogg', '.aac', '.webm', '.flac'];
}

function ensureSettingsSeeded(PDO $pdo): void {
    $count = (int) $pdo->query('SELECT COUNT(*) FROM drive_settings WHERE id = 1')->fetchColumn();
    if ($count === 0) {
        $stmt = $pdo->prepare("
            INSERT INTO drive_settings (
                id, mode, client_id, api_key, apps_script_url, include_subfolders,
                allowed_extensions, auto_refresh_seconds, organization_name,
                app_name, app_subtitle, storage_limit_gb, use_drive_quota
            ) VALUES (
                1, 'none', '', '', '', 1,
                :allowed_extensions, 0, 'LPN YOGYAKARTA',
                'JASVICALL', 'RECORDER', 100, 1
            )
        ");
        $stmt->execute([
            ':allowed_extensions' => json_encode(getDefaultExtensions()),
        ]);
    }
}

function mapSettingsRow(array $row): array {
    $exts = json_decode((string) ($row['allowed_extensions'] ?? ''), true);
    if (!is_array($exts) || count($exts) === 0) {
        $exts = getDefaultExtensions();
    }

    return [
        'mode' => (string) ($row['mode'] ?? 'none'),
        'clientId' => (string) ($row['client_id'] ?? ''),
        'apiKey' => (string) ($row['api_key'] ?? ''),
        'appsScriptUrl' => (string) ($row['apps_script_url'] ?? ''),
        'folderInput' => '',
        'folderId' => '',
        'folderName' => '',
        'resourceKey' => '',
        'includeSubfolders' => ((int) ($row['include_subfolders'] ?? 1)) === 1,
        'allowedExtensions' => array_values(array_map('strval', $exts)),
        'autoRefreshSeconds' => (int) ($row['auto_refresh_seconds'] ?? 0),
        'organizationName' => (string) ($row['organization_name'] ?? 'LPN YOGYAKARTA'),
        'appName' => (string) ($row['app_name'] ?? 'JASVICALL'),
        'appSubtitle' => (string) ($row['app_subtitle'] ?? 'RECORDER'),
        'storageLimitGb' => max(1, (int) ($row['storage_limit_gb'] ?? 100)),
        'useDriveQuota' => ((int) ($row['use_drive_quota'] ?? 1)) === 1,
    ];
}

function fetchSettings(PDO $pdo): array {
    $stmt = $pdo->query('SELECT * FROM drive_settings WHERE id = 1 LIMIT 1');
    $row = $stmt->fetch();
    if (!$row) {
        ensureSettingsSeeded($pdo);
        $row = $pdo->query('SELECT * FROM drive_settings WHERE id = 1 LIMIT 1')->fetch();
    }
    return mapSettingsRow($row ?: []);
}

function normalizeAndSaveSettings(PDO $pdo, array $input): array {
    $allowedModes = ['none', 'oauth', 'apikey', 'apps_script'];
    $mode = in_array((string) ($input['mode'] ?? ''), $allowedModes, true)
        ? (string) $input['mode']
        : 'none';

    $extsRaw = $input['allowedExtensions'] ?? getDefaultExtensions();
    $exts = [];
    if (is_array($extsRaw)) {
        foreach ($extsRaw as $ext) {
            $clean = strtolower(trim((string) $ext));
            if ($clean !== '') {
                $exts[] = str_starts_with($clean, '.') ? $clean : '.' . $clean;
            }
        }
    }
    if (count($exts) === 0) {
        $exts = getDefaultExtensions();
    }

    $stmt = $pdo->prepare("
        INSERT INTO drive_settings (
            id, mode, client_id, api_key, apps_script_url, include_subfolders,
            allowed_extensions, auto_refresh_seconds, organization_name,
            app_name, app_subtitle, storage_limit_gb, use_drive_quota
        ) VALUES (
            1, :mode, :client_id, :api_key, :apps_script_url, :include_subfolders,
            :allowed_extensions, :auto_refresh_seconds, :organization_name,
            :app_name, :app_subtitle, :storage_limit_gb, :use_drive_quota
        )
        ON DUPLICATE KEY UPDATE
            mode = VALUES(mode),
            client_id = VALUES(client_id),
            api_key = VALUES(api_key),
            apps_script_url = VALUES(apps_script_url),
            include_subfolders = VALUES(include_subfolders),
            allowed_extensions = VALUES(allowed_extensions),
            auto_refresh_seconds = VALUES(auto_refresh_seconds),
            organization_name = VALUES(organization_name),
            app_name = VALUES(app_name),
            app_subtitle = VALUES(app_subtitle),
            storage_limit_gb = VALUES(storage_limit_gb),
            use_drive_quota = VALUES(use_drive_quota)
    ");

    $stmt->execute([
        ':mode' => $mode,
        ':client_id' => trim((string) ($input['clientId'] ?? '')),
        ':api_key' => trim((string) ($input['apiKey'] ?? '')),
        ':apps_script_url' => trim((string) ($input['appsScriptUrl'] ?? '')),
        ':include_subfolders' => (!isset($input['includeSubfolders']) || (bool) $input['includeSubfolders']) ? 1 : 0,
        ':allowed_extensions' => json_encode(array_values(array_unique($exts))),
        ':auto_refresh_seconds' => max(0, (int) ($input['autoRefreshSeconds'] ?? 0)),
        ':organization_name' => trim((string) ($input['organizationName'] ?? '')) ?: 'LPN YOGYAKARTA',
        ':app_name' => trim((string) ($input['appName'] ?? '')) ?: 'JASVICALL',
        ':app_subtitle' => trim((string) ($input['appSubtitle'] ?? '')) ?: 'RECORDER',
        ':storage_limit_gb' => max(1, (int) ($input['storageLimitGb'] ?? 100)),
        ':use_drive_quota' => (!isset($input['useDriveQuota']) || (bool) $input['useDriveQuota']) ? 1 : 0,
    ]);

    return fetchSettings($pdo);
}

try {
    $conn = connectJasvicallDb();
    /** @var PDO $pdo */
    $pdo = $conn['pdo'];
    $dbName = $conn['dbName'];
    ensureSettingsSeeded($pdo);
} catch (Throwable $e) {
    respondJson(500, ['error' => 'Koneksi database SQL gagal: ' . $e->getMessage()]);
}

$action = (string) ($_GET['action'] ?? 'get');
$body = readJsonBody();

if ($action === 'get') {
    respondJson(200, [
        'storage' => 'mysql',
        'database' => $dbName,
        'settings' => fetchSettings($pdo),
    ]);
}

if ($action === 'save') {
    if ((string) ($body['mode'] ?? '') === 'oauth') {
        requireSuperAdminSession($pdo);
    }
    $saved = normalizeAndSaveSettings($pdo, $body);
    respondJson(200, [
        'storage' => 'mysql',
        'database' => $dbName,
        'settings' => $saved,
    ]);
}

if ($action === 'sync_local') {
    $current = fetchSettings($pdo);
    $hasLocalConfig = !empty($body['mode']) && $body['mode'] !== 'none';
    $sqlIsDefault = $current['mode'] === 'none'
        && $current['clientId'] === ''
        && $current['apiKey'] === ''
        && $current['appsScriptUrl'] === '';

    if (
        $hasLocalConfig &&
        $sqlIsDefault &&
        $current['mode'] !== 'oauth' &&
        (string) ($body['mode'] ?? '') !== 'oauth'
    ) {
        $current = normalizeAndSaveSettings($pdo, $body);
    }

    respondJson(200, [
        'storage' => 'mysql',
        'database' => $dbName,
        'settings' => $current,
    ]);
}

if ($action === 'reset') {
    $pdo->exec('DELETE FROM drive_settings');
    ensureSettingsSeeded($pdo);
    respondJson(200, [
        'storage' => 'mysql',
        'database' => $dbName,
        'settings' => fetchSettings($pdo),
    ]);
}

respondJson(400, ['error' => 'Aksi tidak dikenal.']);
