<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth-session.php';
startJasvicallSession();

function ensureUsersSeeded(PDO $pdo): void {
    $pdo->exec("DELETE FROM users WHERE id = 'user-superadmin-lpnyogya' OR LOWER(username) = 'lpnyogya'");
    $superCount = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'Super Admin' AND is_active = 1")->fetchColumn();
    if ($superCount === 0) {
        $stmt = $pdo->prepare("
            INSERT IGNORE INTO users (
                id, username, name, email, unit, role, password_hash, is_active,
                drive_folder_input, drive_folder_id, drive_folder_name, drive_resource_key,
                drive_folder_input_2, drive_folder_id_2, drive_folder_name_2, drive_resource_key_2,
                created_at
            ) VALUES (
                :id, :username, :name, :email, :unit, :role, :password_hash, :is_active,
                :drive_folder_input, :drive_folder_id, :drive_folder_name, :drive_resource_key,
                :drive_folder_input_2, :drive_folder_id_2, :drive_folder_name_2, :drive_resource_key_2,
                :created_at
            )
        ");
        $stmt->execute([
            ':id' => 'user-superadmin-default',
            ':username' => 'superadmin',
            ':name' => 'Super Admin',
            ':email' => 'superadmin@jasvicall.local',
            ':unit' => 'Pusat',
            ':role' => 'Super Admin',
            ':password_hash' => password_hash('admin123', PASSWORD_DEFAULT),
            ':is_active' => 1,
            ':drive_folder_input' => '',
            ':drive_folder_id' => '',
            ':drive_folder_name' => '',
            ':drive_resource_key' => '',
            ':drive_folder_input_2' => '',
            ':drive_folder_id_2' => '',
            ':drive_folder_name_2' => '',
            ':drive_resource_key_2' => '',
            ':created_at' => '2025-05-11 00:00:00',
        ]);
    }
}

function extractFolderId(string $input): string {
    $trimmed = trim($input);
    if ($trimmed === '') {
        return '';
    }
    if (preg_match('/\/folders\/([a-zA-Z0-9_-]+)/', $trimmed, $m)) {
        return $m[1];
    }
    if (preg_match('/[?&]id=([a-zA-Z0-9_-]+)/', $trimmed, $m)) {
        return $m[1];
    }
    return explode('?', trim($trimmed, '/'))[0];
}

function extractResourceKey(string $input): string {
    if (preg_match('/[?&]resourcekey=([a-zA-Z0-9_-]+)/i', trim($input), $m)) {
        return $m[1];
    }
    return '';
}

function mapUserRow(array $row): array {
    $dt = strtotime((string) ($row['created_at'] ?? '')) ?: time();
    return [
        'id' => (string) $row['id'],
        'username' => (string) $row['username'],
        'name' => (string) $row['name'],
        'email' => (string) ($row['email'] ?? ''),
        'unit' => (string) ($row['unit'] ?? 'Pusat'),
        'role' => (string) $row['role'],
        'isActive' => ((int) $row['is_active']) === 1,
        'driveFolderInput' => (string) ($row['drive_folder_input'] ?? ''),
        'driveFolderId' => (string) ($row['drive_folder_id'] ?? ''),
        'driveFolderName' => (string) ($row['drive_folder_name'] ?? ''),
        'driveResourceKey' => (string) ($row['drive_resource_key'] ?? ''),
        'driveFolderInput2' => (string) ($row['drive_folder_input_2'] ?? ''),
        'driveFolderId2' => (string) ($row['drive_folder_id_2'] ?? ''),
        'driveFolderName2' => (string) ($row['drive_folder_name_2'] ?? ''),
        'driveResourceKey2' => (string) ($row['drive_resource_key_2'] ?? ''),
        'driveFolderInput3' => (string) ($row['drive_folder_input_3'] ?? ''),
        'driveFolderId3' => (string) ($row['drive_folder_id_3'] ?? ''),
        'driveFolderName3' => (string) ($row['drive_folder_name_3'] ?? ''),
        'driveResourceKey3' => (string) ($row['drive_resource_key_3'] ?? ''),
        'autoRefreshSeconds' => max(0, (int) ($row['auto_refresh_seconds'] ?? 0)),
        'storageLimitGb' => max(1, (int) ($row['storage_limit_gb'] ?? 100)),
        'useDriveQuota' => ((int) ($row['use_drive_quota'] ?? 1)) === 1,
        'createdAt' => date('c', $dt),
    ];
}

function fetchAllUsers(PDO $pdo): array {
    $stmt = $pdo->query("
        SELECT id, username, name, email, unit, role, is_active,
               drive_folder_input, drive_folder_id, drive_folder_name, drive_resource_key,
               drive_folder_input_2, drive_folder_id_2, drive_folder_name_2, drive_resource_key_2,
               drive_folder_input_3, drive_folder_id_3, drive_folder_name_3, drive_resource_key_3,
               auto_refresh_seconds, storage_limit_gb, use_drive_quota,
               created_at
        FROM users
        ORDER BY created_at ASC, name ASC
    ");
    return array_map('mapUserRow', $stmt->fetchAll());
}

function validateRole(string $role): string {
    $allowed = ['Super Admin', 'Admin', 'Operator', 'Viewer'];
    if (!in_array($role, $allowed, true)) {
        respondJson(400, ['error' => 'Role pengguna tidak valid.']);
    }
    return $role;
}

try {
    $conn = connectJasvicallDb();
    /** @var PDO $pdo */
    $pdo = $conn['pdo'];
    $dbName = $conn['dbName'];
    ensureUsersSeeded($pdo);
} catch (Throwable $e) {
    respondJson(500, ['error' => 'Koneksi database SQL gagal: ' . $e->getMessage()]);
}

$action = (string) ($_GET['action'] ?? 'list');
$body = readJsonBody();

if ($action === 'logout') {
    clearJasvicallSession();
    respondJson(200, ['storage' => 'mysql', 'loggedOut' => true]);
}

if ($action === 'list') {
    respondJson(200, [
        'storage' => 'mysql',
        'database' => $dbName,
        'users' => fetchAllUsers($pdo),
    ]);
}

if ($action === 'create') {
    $username = strtolower(trim((string) ($body['username'] ?? '')));
    $name = trim((string) ($body['name'] ?? ''));
    $email = trim((string) ($body['email'] ?? ''));
    $unit = trim((string) ($body['unit'] ?? '')) ?: 'Pusat';
    $role = validateRole((string) ($body['role'] ?? 'Operator'));
    $password = (string) ($body['password'] ?? '');
    $isActive = !isset($body['isActive']) || (bool) $body['isActive'];

    $driveFolderInput = trim((string) ($body['driveFolderInput'] ?? ''));
    $driveFolderId = extractFolderId($driveFolderInput);
    $driveResourceKey = extractResourceKey($driveFolderInput);
    $driveFolderName = trim((string) ($body['driveFolderName'] ?? ''));

    $driveFolderInput2 = trim((string) ($body['driveFolderInput2'] ?? ''));
    $driveFolderId2 = extractFolderId($driveFolderInput2);
    $driveResourceKey2 = extractResourceKey($driveFolderInput2);
    $driveFolderName2 = trim((string) ($body['driveFolderName2'] ?? ''));
    $driveFolderInput3 = trim((string) ($body['driveFolderInput3'] ?? ''));
    $driveFolderId3 = extractFolderId($driveFolderInput3);
    $driveResourceKey3 = extractResourceKey($driveFolderInput3);
    $driveFolderName3 = trim((string) ($body['driveFolderName3'] ?? ''));
    $autoRefreshSeconds = max(0, (int) ($body['autoRefreshSeconds'] ?? 0));
    $storageLimitGb = max(1, (int) ($body['storageLimitGb'] ?? 100));
    $useDriveQuota = (!isset($body['useDriveQuota']) || (bool) $body['useDriveQuota']) ? 1 : 0;

    if ($username === '' || !preg_match('/^[a-z0-9._-]+$/', $username)) {
        respondJson(400, ['error' => 'Username wajib diisi (hanya huruf kecil, angka, titik, garis bawah, atau tanda hubung).']);
    }
    if ($name === '') {
        respondJson(400, ['error' => 'Nama akun wajib diisi.']);
    }
    if (strlen($password) < 4) {
        respondJson(400, ['error' => 'Kata sandi minimal 4 karakter.']);
    }

    $check = $pdo->prepare('SELECT id FROM users WHERE LOWER(username) = :u LIMIT 1');
    $check->execute([':u' => $username]);
    if ($check->fetch()) {
        respondJson(409, ['error' => "Username \"{$username}\" sudah digunakan."]);
    }

    $id = 'user-' . time() . '-' . bin2hex(random_bytes(3));
    $stmt = $pdo->prepare("
        INSERT INTO users (
            id, username, name, email, unit, role, password_hash, is_active,
            drive_folder_input, drive_folder_id, drive_folder_name, drive_resource_key,
            drive_folder_input_2, drive_folder_id_2, drive_folder_name_2, drive_resource_key_2,
            drive_folder_input_3, drive_folder_id_3, drive_folder_name_3, drive_resource_key_3,
            auto_refresh_seconds, storage_limit_gb, use_drive_quota
        ) VALUES (
            :id, :username, :name, :email, :unit, :role, :password_hash, :is_active,
            :drive_folder_input, :drive_folder_id, :drive_folder_name, :drive_resource_key,
            :drive_folder_input_2, :drive_folder_id_2, :drive_folder_name_2, :drive_resource_key_2,
            :drive_folder_input_3, :drive_folder_id_3, :drive_folder_name_3, :drive_resource_key_3,
            :auto_refresh_seconds, :storage_limit_gb, :use_drive_quota
        )
    ");
    $stmt->execute([
        ':id' => $id,
        ':username' => $username,
        ':name' => $name,
        ':email' => $email,
        ':unit' => $unit,
        ':role' => $role,
        ':password_hash' => password_hash($password, PASSWORD_DEFAULT),
        ':is_active' => $isActive ? 1 : 0,
        ':drive_folder_input' => $driveFolderInput,
        ':drive_folder_id' => $driveFolderId,
        ':drive_folder_name' => $driveFolderName,
        ':drive_resource_key' => $driveResourceKey,
        ':drive_folder_input_2' => $driveFolderInput2,
        ':drive_folder_id_2' => $driveFolderId2,
        ':drive_folder_name_2' => $driveFolderName2,
        ':drive_resource_key_2' => $driveResourceKey2,
        ':drive_folder_input_3' => $driveFolderInput3,
        ':drive_folder_id_3' => $driveFolderId3,
        ':drive_folder_name_3' => $driveFolderName3,
        ':drive_resource_key_3' => $driveResourceKey3,
        ':auto_refresh_seconds' => $autoRefreshSeconds,
        ':storage_limit_gb' => $storageLimitGb,
        ':use_drive_quota' => $useDriveQuota,
    ]);

    $users = fetchAllUsers($pdo);
    $created = null;
    foreach ($users as $u) {
        if ($u['id'] === $id) {
            $created = $u;
            break;
        }
    }

    respondJson(201, [
        'storage' => 'mysql',
        'user' => $created,
        'users' => $users,
    ]);
}

if ($action === 'update') {
    $id = trim((string) ($body['id'] ?? ''));
    if ($id === '') {
        respondJson(400, ['error' => 'ID akun wajib diisi.']);
    }

    $existingStmt = $pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
    $existingStmt->execute([':id' => $id]);
    $existing = $existingStmt->fetch();
    if (!$existing) {
        respondJson(404, ['error' => 'Akun pengguna tidak ditemukan.']);
    }

    $username = strtolower(trim((string) ($body['username'] ?? $existing['username'])));
    $name = trim((string) ($body['name'] ?? $existing['name']));
    $email = trim((string) ($body['email'] ?? ''));
    $unit = trim((string) ($body['unit'] ?? '')) ?: 'Pusat';
    $role = validateRole((string) ($body['role'] ?? $existing['role']));
    $isActive = isset($body['isActive']) ? (bool) $body['isActive'] : (((int) $existing['is_active']) === 1);
    $password = (string) ($body['password'] ?? '');
    $autoRefreshSeconds = max(0, (int) ($body['autoRefreshSeconds'] ?? $existing['auto_refresh_seconds'] ?? 0));
    $storageLimitGb = max(1, (int) ($body['storageLimitGb'] ?? $existing['storage_limit_gb'] ?? 100));
    $useDriveQuota = array_key_exists('useDriveQuota', $body)
        ? ((bool) $body['useDriveQuota'] ? 1 : 0)
        : ((int) ($existing['use_drive_quota'] ?? 1));

    if ($username === '' || !preg_match('/^[a-z0-9._-]+$/', $username)) {
        respondJson(400, ['error' => 'Username tidak valid.']);
    }
    if ($name === '') {
        respondJson(400, ['error' => 'Nama akun wajib diisi.']);
    }
    if ($password !== '' && strlen($password) < 4) {
        respondJson(400, ['error' => 'Kata sandi baru minimal 4 karakter.']);
    }

    $dupCheck = $pdo->prepare('SELECT id FROM users WHERE LOWER(username) = :u AND id <> :id LIMIT 1');
    $dupCheck->execute([':u' => $username, ':id' => $id]);
    if ($dupCheck->fetch()) {
        respondJson(409, ['error' => "Username \"{$username}\" sudah digunakan akun lain."]);
    }

    $remStmt = $pdo->prepare("SELECT COUNT(*) FROM users WHERE id <> :id AND role = 'Super Admin' AND is_active = 1");
    $remStmt->execute([':id' => $id]);
    $remainingSuper = (int) $remStmt->fetchColumn();
    if ($existing['role'] === 'Super Admin' && $remainingSuper === 0 && ($role !== 'Super Admin' || !$isActive)) {
        respondJson(400, ['error' => 'Minimal harus ada 1 akun Super Admin yang aktif.']);
    }

    $driveFolderInput = trim((string) ($body['driveFolderInput'] ?? $existing['drive_folder_input']));
    $driveFolderId = extractFolderId($driveFolderInput);
    $driveResourceKey = extractResourceKey($driveFolderInput);
    $folderChanged = $driveFolderId !== (string) $existing['drive_folder_id'];
    $driveFolderName = array_key_exists('driveFolderName', $body)
        ? trim((string) $body['driveFolderName'])
        : ($folderChanged ? '' : (string) $existing['drive_folder_name']);

    $driveFolderInput2 = trim((string) ($body['driveFolderInput2'] ?? ($existing['drive_folder_input_2'] ?? '')));
    $driveFolderId2 = extractFolderId($driveFolderInput2);
    $driveResourceKey2 = extractResourceKey($driveFolderInput2);
    $folderChanged2 = $driveFolderId2 !== (string) ($existing['drive_folder_id_2'] ?? '');
    $driveFolderName2 = array_key_exists('driveFolderName2', $body)
        ? trim((string) $body['driveFolderName2'])
        : ($folderChanged2 ? '' : (string) ($existing['drive_folder_name_2'] ?? ''));
    $driveFolderInput3 = trim((string) ($body['driveFolderInput3'] ?? ($existing['drive_folder_input_3'] ?? '')));
    $driveFolderId3 = extractFolderId($driveFolderInput3);
    $driveResourceKey3 = extractResourceKey($driveFolderInput3);
    $folderChanged3 = $driveFolderId3 !== (string) ($existing['drive_folder_id_3'] ?? '');
    $driveFolderName3 = array_key_exists('driveFolderName3', $body) ? trim((string) $body['driveFolderName3']) : ($folderChanged3 ? '' : (string) ($existing['drive_folder_name_3'] ?? ''));

    $passwordHash = $password !== '' ? password_hash($password, PASSWORD_DEFAULT) : (string) $existing['password_hash'];

    $stmt = $pdo->prepare("
        UPDATE users SET
            username = :username,
            name = :name,
            email = :email,
            unit = :unit,
            role = :role,
            password_hash = :password_hash,
            is_active = :is_active,
            drive_folder_input = :drive_folder_input,
            drive_folder_id = :drive_folder_id,
            drive_folder_name = :drive_folder_name,
            drive_resource_key = :drive_resource_key,
            drive_folder_input_2 = :drive_folder_input_2,
            drive_folder_id_2 = :drive_folder_id_2,
            drive_folder_name_2 = :drive_folder_name_2,
            drive_resource_key_2 = :drive_resource_key_2,
            drive_folder_input_3 = :drive_folder_input_3,
            drive_folder_id_3 = :drive_folder_id_3,
            drive_folder_name_3 = :drive_folder_name_3,
            drive_resource_key_3 = :drive_resource_key_3,
            auto_refresh_seconds = :auto_refresh_seconds,
            storage_limit_gb = :storage_limit_gb,
            use_drive_quota = :use_drive_quota
        WHERE id = :id
    ");
    $stmt->execute([
        ':id' => $id,
        ':username' => $username,
        ':name' => $name,
        ':email' => $email,
        ':unit' => $unit,
        ':role' => $role,
        ':password_hash' => $passwordHash,
        ':is_active' => $isActive ? 1 : 0,
        ':drive_folder_input' => $driveFolderInput,
        ':drive_folder_id' => $driveFolderId,
        ':drive_folder_name' => $driveFolderName,
        ':drive_resource_key' => $driveResourceKey,
        ':drive_folder_input_2' => $driveFolderInput2,
        ':drive_folder_id_2' => $driveFolderId2,
        ':drive_folder_name_2' => $driveFolderName2,
        ':drive_resource_key_2' => $driveResourceKey2,
        ':drive_folder_input_3' => $driveFolderInput3,
        ':drive_folder_id_3' => $driveFolderId3,
        ':drive_folder_name_3' => $driveFolderName3,
        ':drive_resource_key_3' => $driveResourceKey3,
        ':auto_refresh_seconds' => $autoRefreshSeconds,
        ':storage_limit_gb' => $storageLimitGb,
        ':use_drive_quota' => $useDriveQuota,
    ]);

    respondJson(200, [
        'storage' => 'mysql',
        'users' => fetchAllUsers($pdo),
    ]);
}

if ($action === 'delete') {
    $id = trim((string) ($body['id'] ?? ''));
    $activeUserId = trim((string) ($body['activeUserId'] ?? ''));
    if ($id === '') {
        respondJson(400, ['error' => 'ID akun wajib diisi.']);
    }
    if ($id === $activeUserId) {
        respondJson(400, ['error' => 'Tidak dapat menghapus akun yang sedang aktif login.']);
    }

    $existingStmt = $pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
    $existingStmt->execute([':id' => $id]);
    $existing = $existingStmt->fetch();
    if (!$existing) {
        respondJson(404, ['error' => 'Akun tidak ditemukan.']);
    }

    $remStmt = $pdo->prepare("SELECT COUNT(*) FROM users WHERE id <> :id AND role = 'Super Admin' AND is_active = 1");
    $remStmt->execute([':id' => $id]);
    if ($existing['role'] === 'Super Admin' && (int) $remStmt->fetchColumn() === 0) {
        respondJson(400, ['error' => 'Minimal harus ada 1 akun Super Admin yang aktif.']);
    }

    $delStmt = $pdo->prepare('DELETE FROM users WHERE id = :id');
    $delStmt->execute([':id' => $id]);

    respondJson(200, [
        'storage' => 'mysql',
        'users' => fetchAllUsers($pdo),
    ]);
}

if ($action === 'login') {
    // A new login attempt replaces any prior server-side identity, including on failure.
    $_SESSION = [];
    session_regenerate_id(true);
    $username = strtolower(trim((string) ($body['username'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    $stmt = $pdo->prepare('SELECT * FROM users WHERE LOWER(username) = :u LIMIT 1');
    $stmt->execute([':u' => $username]);
    $found = $stmt->fetch();

    if (!$found) {
        respondJson(401, ['error' => 'Username atau kata sandi salah.']);
    }

    $storedHash = (string) $found['password_hash'];
    $verified = password_verify($password, $storedHash) || hash_equals($storedHash, $password);
    if (!$verified) {
        respondJson(401, ['error' => 'Username atau kata sandi salah.']);
    }
    if (((int) $found['is_active']) !== 1) {
        respondJson(403, ['error' => 'Akun ini sedang dinonaktifkan. Hubungi Super Admin.']);
    }

    $_SESSION['jasvicall_user_id'] = (string) $found['id'];
    $_SESSION['jasvicall_user_role'] = (string) $found['role'];

    respondJson(200, [
        'storage' => 'mysql',
        'user' => mapUserRow($found),
    ]);
}

if ($action === 'sync_local') {
    $incoming = $body['users'] ?? [];
    if (is_array($incoming)) {
        foreach ($incoming as $u) {
            if (!is_array($u)) {
                continue;
            }
            $uname = strtolower(trim((string) ($u['username'] ?? '')));
            $uid = trim((string) ($u['id'] ?? ''));
            if ($uname === '' || $uid === '' || $uname === 'lpnyogya' || $uid === 'user-superadmin-lpnyogya') {
                continue;
            }
            $role = in_array((string) ($u['role'] ?? ''), ['Super Admin', 'Admin', 'Operator', 'Viewer'], true)
                ? (string) $u['role']
                : 'Operator';

            $folderInput = trim((string) ($u['driveFolderInput'] ?? ''));
            $folderId = trim((string) ($u['driveFolderId'] ?? '')) ?: extractFolderId($folderInput);
            $folderName = trim((string) ($u['driveFolderName'] ?? ''));
            $resourceKey = trim((string) ($u['driveResourceKey'] ?? '')) ?: extractResourceKey($folderInput);

            $folderInput2 = trim((string) ($u['driveFolderInput2'] ?? ''));
            $folderId2 = trim((string) ($u['driveFolderId2'] ?? '')) ?: extractFolderId($folderInput2);
            $folderName2 = trim((string) ($u['driveFolderName2'] ?? ''));
            $resourceKey2 = trim((string) ($u['driveResourceKey2'] ?? '')) ?: extractResourceKey($folderInput2);
            $folderInput3 = trim((string) ($u['driveFolderInput3'] ?? ''));
            $folderId3 = trim((string) ($u['driveFolderId3'] ?? '')) ?: extractFolderId($folderInput3);
            $folderName3 = trim((string) ($u['driveFolderName3'] ?? ''));
            $resourceKey3 = trim((string) ($u['driveResourceKey3'] ?? '')) ?: extractResourceKey($folderInput3);

            $pw = (string) ($u['password'] ?? '');
            $hash = $pw !== '' ? password_hash($pw, PASSWORD_DEFAULT) : password_hash('admin123', PASSWORD_DEFAULT);

            $check = $pdo->prepare('SELECT id, drive_folder_id, drive_folder_id_2 FROM users WHERE id = :id OR LOWER(username) = :u LIMIT 1');
            $check->execute([':id' => $uid, ':u' => $uname]);
            $row = $check->fetch();

            if (!$row) {
                $ins = $pdo->prepare("
                    INSERT INTO users (
                        id, username, name, email, unit, role, password_hash, is_active,
                        drive_folder_input, drive_folder_id, drive_folder_name, drive_resource_key,
                        drive_folder_input_2, drive_folder_id_2, drive_folder_name_2, drive_resource_key_2,
                        drive_folder_input_3, drive_folder_id_3, drive_folder_name_3, drive_resource_key_3,
                        auto_refresh_seconds, storage_limit_gb, use_drive_quota
                    ) VALUES (
                        :id, :username, :name, :email, :unit, :role, :password_hash, :is_active,
                        :drive_folder_input, :drive_folder_id, :drive_folder_name, :drive_resource_key,
                        :drive_folder_input_2, :drive_folder_id_2, :drive_folder_name_2, :drive_resource_key_2,
                        :drive_folder_input_3, :drive_folder_id_3, :drive_folder_name_3, :drive_resource_key_3,
                        :auto_refresh_seconds, :storage_limit_gb, :use_drive_quota
                    )
                ");
                $ins->execute([
                    ':id' => $uid,
                    ':username' => $uname,
                    ':name' => trim((string) ($u['name'] ?? $uname)),
                    ':email' => trim((string) ($u['email'] ?? '')),
                    ':unit' => trim((string) ($u['unit'] ?? '')) ?: 'Pusat',
                    ':role' => $role,
                    ':password_hash' => $hash,
                    ':is_active' => (!isset($u['isActive']) || (bool) $u['isActive']) ? 1 : 0,
                    ':drive_folder_input' => $folderInput,
                    ':drive_folder_id' => $folderId,
                    ':drive_folder_name' => $folderName,
                    ':drive_resource_key' => $resourceKey,
                    ':drive_folder_input_2' => $folderInput2,
                    ':drive_folder_id_2' => $folderId2,
                    ':drive_folder_name_2' => $folderName2,
                    ':drive_resource_key_2' => $resourceKey2,
                    ':drive_folder_input_3' => $folderInput3,
                    ':drive_folder_id_3' => $folderId3,
                    ':drive_folder_name_3' => $folderName3,
                    ':drive_resource_key_3' => $resourceKey3,
                    ':auto_refresh_seconds' => max(0, (int) ($u['autoRefreshSeconds'] ?? 0)),
                    ':storage_limit_gb' => max(1, (int) ($u['storageLimitGb'] ?? 100)),
                    ':use_drive_quota' => (!isset($u['useDriveQuota']) || (bool) $u['useDriveQuota']) ? 1 : 0,
                ]);
            } elseif ((string) $row['drive_folder_id'] === '' && $folderId !== '') {
                $upd = $pdo->prepare("
                    UPDATE users SET
                        drive_folder_input = :drive_folder_input,
                        drive_folder_id = :drive_folder_id,
                        drive_folder_name = :drive_folder_name,
                        drive_resource_key = :drive_resource_key
                    WHERE id = :id
                ");
                $upd->execute([
                    ':id' => $row['id'],
                    ':drive_folder_input' => $folderInput,
                    ':drive_folder_id' => $folderId,
                    ':drive_folder_name' => $folderName,
                    ':drive_resource_key' => $resourceKey,
                ]);
            }
        }
    }

    respondJson(200, [
        'storage' => 'mysql',
        'users' => fetchAllUsers($pdo),
    ]);
}

if ($action === 'reset') {
    $pdo->exec('DELETE FROM users');
    ensureUsersSeeded($pdo);
    respondJson(200, [
        'storage' => 'mysql',
        'users' => fetchAllUsers($pdo),
    ]);
}

respondJson(400, ['error' => 'Aksi tidak dikenal.']);
