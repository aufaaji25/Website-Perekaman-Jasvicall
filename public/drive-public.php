<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

function respondJson(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function isValidDriveId(string $id): bool {
    return (bool) preg_match('/^[a-zA-Z0-9_-]{10,120}$/', $id);
}

$action = $_GET['action'] ?? 'list';

if ($action === 'stream') {
    @set_time_limit(0);
    $fileId = trim((string) ($_GET['fileId'] ?? ''));
    if (!isValidDriveId($fileId)) {
        respondJson(400, ['error' => 'File ID tidak valid.']);
    }

    $downloadUrl = 'https://drive.google.com/uc?export=download&id=' . rawurlencode($fileId);
    $reqHeaders = [
        'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    ];
    if (!empty($_SERVER['HTTP_RANGE'])) {
        $reqHeaders[] = 'Range: ' . $_SERVER['HTTP_RANGE'];
    }

    $ctx = stream_context_create([
        'http' => [
            'method' => 'GET',
            'follow_location' => 1,
            'max_redirects' => 8,
            'timeout' => 120,
            'ignore_errors' => true,
            'header' => implode("\r\n", $reqHeaders) . "\r\n",
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ],
    ]);

    $fp = @fopen($downloadUrl, 'rb', false, $ctx);
    if ($fp === false) {
        respondJson(502, ['error' => 'Gagal melakukan streaming file dari Google Drive.']);
    }

    $meta = stream_get_meta_data($fp);
    $wrapperHeaders = $meta['wrapper_data'] ?? [];

    // Keep only the headers from the final HTTP response (after redirects)
    $finalHeaders = [];
    if (is_array($wrapperHeaders)) {
        foreach ($wrapperHeaders as $hline) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $hline)) {
                $finalHeaders = [$hline];
            } else {
                $finalHeaders[] = $hline;
            }
        }
    }

    header_remove('Content-Type');
    foreach ($finalHeaders as $hline) {
        if (preg_match('#^HTTP/\S+\s+(\d{3})#', $hline, $m)) {
            $code = (int) $m[1];
            if ($code >= 200 && $code < 400) {
                http_response_code($code);
            }
        } elseif (str_contains($hline, ':')) {
            [$name, $val] = explode(':', $hline, 2);
            $lower = strtolower(trim($name));
            if (in_array($lower, ['content-type', 'content-length', 'content-range', 'accept-ranges'], true)) {
                header(trim($name) . ': ' . trim($val), true);
            }
        }
    }

    if (!headers_sent()) {
        header('Accept-Ranges: bytes', false);
    }

    while (!feof($fp)) {
        $chunk = fread($fp, 65536);
        if ($chunk === false || $chunk === '') {
            break;
        }
        echo $chunk;
        if (ob_get_level() > 0) {
            @ob_flush();
        }
        flush();
    }
    fclose($fp);
    exit;
}

$folderId = trim((string) ($_GET['folderId'] ?? ''));
if (!isValidDriveId($folderId)) {
    respondJson(400, ['error' => 'Folder ID Google Drive tidak valid.']);
}

$resourceKey = trim((string) ($_GET['resourceKey'] ?? ''));
$includeSubfolders = ($_GET['includeSubfolders'] ?? '1') !== '0';

function fetchHtmlPage(string $url): array {
    $ctx = stream_context_create([
        'http' => [
            'method' => 'GET',
            'follow_location' => 1,
            'max_redirects' => 6,
            'timeout' => 20,
            'ignore_errors' => true,
            'header' => "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\n",
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ],
    ]);

    $body = @file_get_contents($url, false, $ctx);
    $respHeaders = $http_response_header ?? [];
    $code = 0;
    $location = '';
    foreach ($respHeaders as $h) {
        if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) {
            $code = (int) $m[1];
        } elseif (stripos($h, 'Location:') === 0) {
            $location = trim(substr($h, 9));
        }
    }

    return [
        'ok' => is_string($body) && $code >= 200 && $code < 300,
        'code' => $code,
        'finalUrl' => $location,
        'body' => is_string($body) ? $body : '',
    ];
}

function fetchFileHeadInfo(string $fileId): array {
    $url = 'https://drive.google.com/uc?export=download&id=' . rawurlencode($fileId);
    $ctx = stream_context_create([
        'http' => [
            'method' => 'HEAD',
            'follow_location' => 1,
            'max_redirects' => 6,
            'timeout' => 10,
            'ignore_errors' => true,
            'header' => "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\n",
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ],
    ]);

    $headers = @get_headers($url, false, $ctx);
    if (!is_array($headers)) {
        return ['size' => null, 'mimeType' => null];
    }

    $size = null;
    $mimeType = null;
    foreach ($headers as $h) {
        if (stripos($h, 'Content-Length:') === 0) {
            $val = (int) trim(substr($h, 15));
            if ($val > 0) {
                $size = (string) $val;
            }
        } elseif (stripos($h, 'Content-Type:') === 0) {
            $val = trim(explode(';', substr($h, 13))[0]);
            if ($val !== '' && $val !== 'application/binary' && !str_starts_with(strtolower($val), 'text/html')) {
                $mimeType = $val;
            }
        }
    }
    return ['size' => $size, 'mimeType' => $mimeType];
}

function parseDateTimeFromContext(string $fileName, string $folderDateContext, string $lastModifiedText): string {
    if (preg_match('/(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)/', $fileName, $m)) {
        $ts = strtotime($m[1]);
        if ($ts !== false) {
            return date('c', $ts);
        }
    }
    if (preg_match('/(\d{4}-\d{2}-\d{2})[_\s-]?(\d{2})?(\d{2})?/', $fileName, $m)) {
        $dateStr = $m[1];
        if (!empty($m[2]) && !empty($m[3])) {
            $dateStr .= ' ' . $m[2] . ':' . $m[3] . ':00';
        }
        $ts = strtotime($dateStr);
        if ($ts !== false) {
            return date('c', $ts);
        }
    }

    $cleanModified = trim(str_replace("\xE2\x80\xAF", ' ', $lastModifiedText));
    if ($folderDateContext !== '') {
        $combined = $folderDateContext . ($cleanModified !== '' ? ' ' . $cleanModified : '');
        $ts = strtotime($combined);
        if ($ts !== false) {
            return date('c', $ts);
        }
        $tsDate = strtotime($folderDateContext);
        if ($tsDate !== false) {
            return date('c', $tsDate);
        }
    }

    if ($cleanModified !== '') {
        $ts = strtotime($cleanModified);
        if ($ts !== false) {
            return date('c', $ts);
        }
    }

    return date('c');
}

function extractDestinationNumber(array $pathParts, string $fileName): string {
    // Check folder names from deepest to shallowest (e.g. 08176951687, +628..., 0274...)
    for ($i = count($pathParts) - 1; $i >= 0; $i--) {
        $part = trim($pathParts[$i]);
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $part)) {
            continue;
        }
        if (preg_match('/^\+?[\d\s-]{5,20}$/', $part)) {
            return $part;
        }
        if (preg_match('/((?:\+?62|0)\d{6,14})/', $part, $m)) {
            return $m[1];
        }
    }
    if (preg_match('/((?:\+?62|0)\d{6,14})/', $fileName, $m)) {
        return $m[1];
    }
    return '';
}

function guessMimeFromName(string $name, string $fallbackMime = ''): string {
    if ($fallbackMime !== '' && $fallbackMime !== 'application/octet-stream') {
        return $fallbackMime;
    }
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    return match ($ext) {
        'mp3' => 'audio/mpeg',
        'wav' => 'audio/wav',
        'm4a' => 'audio/mp4',
        'mp4' => 'video/mp4',
        'ogg' => 'audio/ogg',
        'aac' => 'audio/aac',
        'webm' => 'audio/webm',
        'flac' => 'audio/flac',
        default => 'audio/mpeg',
    };
}

function isMediaCandidate(string $name, string $mime): bool {
    $lowerMime = strtolower($mime);
    if (str_starts_with($lowerMime, 'audio/') || $lowerMime === 'video/mp4' || $lowerMime === 'video/webm') {
        return true;
    }
    return (bool) preg_match('/\.(mp3|wav|m4a|mp4|ogg|aac|webm|flac)$/i', $name);
}

$queue = [
    [
        'id' => $folderId,
        'depth' => 0,
        'dateContext' => '',
        'pathParts' => [],
    ],
];
$visited = [];
$rootFolderName = '';
$discoveredFiles = [];
$maxFolders = 150;
$maxDepth = 6;

while (!empty($queue) && count($visited) < $maxFolders) {
    $current = array_shift($queue);
    $curId = $current['id'];
    if (isset($visited[$curId])) {
        continue;
    }
    $visited[$curId] = true;

    $viewUrl = 'https://drive.google.com/embeddedfolderview?id=' . rawurlencode($curId);
    if ($resourceKey !== '' && $curId === $folderId) {
        $viewUrl .= '&resourcekey=' . rawurlencode($resourceKey);
    }

    $page = fetchHtmlPage($viewUrl);
    if (!$page['ok'] || str_contains($page['finalUrl'], 'accounts.google.com')) {
        if ($curId === $folderId) {
            respondJson(403, [
                'error' => 'Folder Google Drive tidak dapat diakses secara publik (masih dibatasi). Pastikan izin bagikan folder disetel ke "Siapa saja yang memiliki link (Pelihat)".',
            ]);
        }
        continue;
    }

    $dom = new DOMDocument();
    libxml_use_internal_errors(true);
    @$dom->loadHTML('<?xml encoding="utf-8" ?>' . $page['body']);
    libxml_clear_errors();
    $xpath = new DOMXPath($dom);

    if ($curId === $folderId) {
        $titleNodes = $xpath->query('//title');
        if ($titleNodes && $titleNodes->length > 0) {
            $rootFolderName = trim($titleNodes->item(0)->textContent);
        }
    }

    $entries = $xpath->query('//*[contains(concat(" ", normalize-space(@class), " "), " flip-entry ")]');
    if (!$entries) {
        continue;
    }

    foreach ($entries as $entry) {
        if (!$entry instanceof DOMElement) {
            continue;
        }
        $entryIdAttr = $entry->getAttribute('id');
        if (!str_starts_with($entryIdAttr, 'entry-')) {
            continue;
        }
        $itemId = substr($entryIdAttr, 6);
        if (!isValidDriveId($itemId)) {
            continue;
        }

        $linkNode = $xpath->query('.//a[@href]', $entry)->item(0);
        $href = $linkNode instanceof DOMElement ? $linkNode->getAttribute('href') : '';
        $titleNode = $xpath->query('.//*[contains(concat(" ", normalize-space(@class), " "), " flip-entry-title ")]', $entry)->item(0);
        $itemTitle = $titleNode ? trim($titleNode->textContent) : '';
        if ($itemTitle === '') {
            continue;
        }

        $modNode = $xpath->query('.//*[contains(concat(" ", normalize-space(@class), " "), " flip-entry-last-modified ")]', $entry)->item(0);
        $modText = $modNode ? trim($modNode->textContent) : '';

        if (str_contains($href, '/drive/folders/')) {
            if ($includeSubfolders && $current['depth'] < $maxDepth) {
                $nextDateContext = $current['dateContext'];
                if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $itemTitle)) {
                    $nextDateContext = $itemTitle;
                }
                $nextParts = $current['pathParts'];
                $nextParts[] = $itemTitle;
                $queue[] = [
                    'id' => $itemId,
                    'depth' => $current['depth'] + 1,
                    'dateContext' => $nextDateContext,
                    'pathParts' => $nextParts,
                ];
            }
            continue;
        }

        $mimeFromIcon = '';
        $iconImg = $xpath->query('.//*[contains(@class, "flip-entry-list-icon")]//img[@src]', $entry)->item(0);
        if ($iconImg instanceof DOMElement) {
            $src = $iconImg->getAttribute('src');
            if (preg_match('#/type/([^/?]+/[^/?]+)#', $src, $mm)) {
                $mimeFromIcon = $mm[1];
            }
        }

        if (!isMediaCandidate($itemTitle, $mimeFromIcon)) {
            continue;
        }

        $isoTime = parseDateTimeFromContext($itemTitle, $current['dateContext'], $modText);
        $destNumber = extractDestinationNumber($current['pathParts'], $itemTitle);
        $folderDate = $current['dateContext'] !== '' ? $current['dateContext'] : substr($isoTime, 0, 10);
        $folderPath = implode(' / ', $current['pathParts']);

        $discoveredFiles[] = [
            'id' => $itemId,
            'name' => $itemTitle,
            'mimeType' => guessMimeFromName($itemTitle, $mimeFromIcon),
            'size' => '0',
            'createdTime' => $isoTime,
            'modifiedTime' => $isoTime,
            'destinationNumber' => $destNumber,
            'folderDate' => $folderDate,
            'folderPath' => $folderPath,
            'webViewLink' => 'https://drive.google.com/file/d/' . $itemId . '/view',
            'streamUrl' => './drive-public.php?action=stream&fileId=' . rawurlencode($itemId),
        ];
    }
}

$headCount = min(count($discoveredFiles), 60);
for ($i = 0; $i < $headCount; $i++) {
    $info = fetchFileHeadInfo($discoveredFiles[$i]['id']);
    if ($info['size'] !== null) {
        $discoveredFiles[$i]['size'] = $info['size'];
    }
    if ($info['mimeType'] !== null) {
        $discoveredFiles[$i]['mimeType'] = $info['mimeType'];
    }
}

respondJson(200, [
    'folderName' => $rootFolderName !== '' ? $rootFolderName : null,
    'foldersScanned' => count($visited),
    'files' => $discoveredFiles,
]);
