<?php
/**
 * Роутер для локального `php -S` (только разработка и QA, на проде nginx).
 * Статика отдаётся как есть, /api/*.php исполняется, остальное — SPA (index.html).
 * Запуск: PHP_CLI_SERVER_WORKERS=16 php -S localhost:8137 scripts/dev_router.php
 */
if (PHP_SAPI !== 'cli-server') { http_response_code(404); exit; }
$root = dirname(__DIR__);
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/');
if (str_contains($path, '..')) { http_response_code(400); exit; }
$file = $root . $path;
if (preg_match('#^/p/[^/]+/?$#', $path)) { require $root . '/p.php'; return true; }
if ($path !== '/' && is_file($file)) {
    if (str_ends_with($file, '.php')) {
        chdir(dirname($file));
        $_SERVER['SCRIPT_NAME'] = $path;
        $_SERVER['SCRIPT_FILENAME'] = $file;
        require $file;
        return true;
    }
    return false;
}
require $root . '/index.html';
return true;
