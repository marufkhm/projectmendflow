<?php
/**
 * Фильтры людей в разделе «Сеть» (зона Маруфа).
 * Колонки профиля проверяются по таблице users, поэтому старые базы без них не ломаются.
 */

const MF_NETWORK_PAGE = 100;
const MF_NETWORK_CANDIDATES = 5000;
const MF_NETWORK_FACET_LIMIT = 50;
/** Поля профиля, по которым можно отбирать людей. */
const MF_NETWORK_FIELDS = ['organization', 'city', 'specialty', 'country', 'education'];
const MF_NETWORK_SORTS = ['new', 'active', 'name', 'mutual'];
const MF_NETWORK_ACTIVE_DAYS = [7, 30];

function mfNetworkHasInterestsTable(PDO $pdo): bool
{
    static $has = null;
    if ($has === null) {
        try {
            $has = (bool)$pdo->query("SHOW TABLES LIKE 'user_interests'")->fetchColumn();
        } catch (Throwable $e) {
            $has = false;
        }
    }
    return $has;
}

/** Разбирает параметры запроса. Неизвестные значения отбрасываются. */
function mfNetworkParseFilters(array $get, array $userCols, PDO $pdo): array
{
    $f = ['fields' => [], 'interest' => '', 'active' => 0, 'mutual' => false, 'sort' => 'new'];
    foreach (MF_NETWORK_FIELDS as $col) {
        $v = trim((string)($get[$col] ?? ''));
        if ($v !== '' && in_array($col, $userCols, true)) $f['fields'][$col] = mb_substr($v, 0, 190);
    }
    $interest = trim((string)($get['interest'] ?? ''));
    $hasInterests = in_array('interest1', $userCols, true) || mfNetworkHasInterestsTable($pdo);
    if ($interest !== '' && $hasInterests) $f['interest'] = mb_substr($interest, 0, 80);
    $active = (int)($get['active'] ?? 0);
    if (in_array($active, MF_NETWORK_ACTIVE_DAYS, true) && in_array('last_seen', $userCols, true)) $f['active'] = $active;
    $f['mutual'] = !empty($get['mutual']);
    $sort = (string)($get['sort'] ?? 'new');
    $f['sort'] = in_array($sort, MF_NETWORK_SORTS, true) ? $sort : 'new';
    if ($f['sort'] === 'active' && !in_array('last_seen', $userCols, true)) $f['sort'] = 'new';

    $public = $f['fields'];
    if ($f['interest'] !== '') $public['interest'] = $f['interest'];
    if ($f['active']) $public['active'] = $f['active'];
    if ($f['mutual']) $public['mutual'] = 1;
    if ($f['sort'] !== 'new') $public['sort'] = $f['sort'];
    $f['public'] = $public;
    return $f;
}

/** Друзья пользователя. */
function mfNetworkFriendIds(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare("SELECT CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END
        FROM friendships WHERE status = 'accepted' AND (sender_id = ? OR receiver_id = ?)");
    $st->execute([$userId, $userId, $userId]);
    return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
}

/** Число общих друзей зрителя с каждым человеком: [user_id => count]. */
function mfNetworkMutualCounts(PDO $pdo, int $viewerId): array
{
    static $cache = [];
    if (isset($cache[$viewerId])) return $cache[$viewerId];
    $friends = mfNetworkFriendIds($pdo, $viewerId);
    if (!$friends) return $cache[$viewerId] = [];
    $ph = implode(',', array_fill(0, count($friends), '?'));
    $st = $pdo->prepare("
        SELECT other_id, COUNT(*) AS c FROM (
            SELECT receiver_id AS other_id FROM friendships WHERE status = 'accepted' AND sender_id IN ($ph)
            UNION ALL
            SELECT sender_id AS other_id FROM friendships WHERE status = 'accepted' AND receiver_id IN ($ph)
        ) t WHERE other_id <> ? GROUP BY other_id
    ");
    $st->execute(array_merge($friends, $friends, [$viewerId]));
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) $out[(int)$r['other_id']] = (int)$r['c'];
    return $cache[$viewerId] = $out;
}

/**
 * Условия WHERE для всех фильтров, кроме $skip (так считаются варианты одного фильтра).
 * @return array{0:string,1:array}
 */
function mfNetworkWhere(PDO $pdo, int $viewerId, array $f, array $userCols, string $roleFilter, string $skip = ''): array
{
    $parts = [];
    $params = [];
    if ($roleFilter !== '') $parts[] = preg_replace('/^\s*WHERE\s+/i', '', $roleFilter);
    if (function_exists('userIsActiveSql')) $parts[] = userIsActiveSql('u');
    if ($viewerId > 0) $parts[] = 'u.id <> ' . (int)$viewerId;
    foreach ($f['fields'] as $col => $v) {
        if ($col === $skip) continue;
        $parts[] = "u.{$col} = ?";
        $params[] = $v;
    }
    if ($f['interest'] !== '' && $skip !== 'interest') {
        $or = [];
        foreach (['interest1', 'interest2', 'interest3'] as $c) {
            if (in_array($c, $userCols, true)) { $or[] = "u.{$c} = ?"; $params[] = $f['interest']; }
        }
        if (mfNetworkHasInterestsTable($pdo)) {
            $or[] = 'EXISTS (SELECT 1 FROM user_interests ui WHERE ui.user_id = u.id AND ui.interest_name = ?)';
            $params[] = $f['interest'];
        }
        $parts[] = $or ? '(' . implode(' OR ', $or) . ')' : '1=0';
    }
    if ($f['active'] && $skip !== 'active') {
        $parts[] = 'u.last_seen >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ' . (int)$f['active'] . ' DAY)';
    }
    if ($f['mutual'] && $skip !== 'mutual') {
        $ids = array_keys(mfNetworkMutualCounts($pdo, $viewerId));
        $parts[] = $ids ? 'u.id IN (' . implode(',', array_map('intval', $ids)) . ')' : '1=0';
    }
    return [$parts ? 'WHERE ' . implode(' AND ', $parts) : '', $params];
}

/** Все подходящие id в нужном порядке (не больше MF_NETWORK_CANDIDATES). */
function mfNetworkMatchIds(PDO $pdo, int $viewerId, array $f, array $userCols, string $roleFilter): array
{
    [$where, $params] = mfNetworkWhere($pdo, $viewerId, $f, $userCols, $roleFilter);
    $order = [
        'new'    => 'u.created_at DESC, u.id DESC',
        'active' => 'u.last_seen IS NULL, u.last_seen DESC, u.id DESC',
        'name'   => 'u.first_name ASC, u.last_name ASC, u.id ASC',
        'mutual' => 'u.created_at DESC, u.id DESC',
    ][$f['sort']];
    $st = $pdo->prepare("SELECT u.id FROM users u {$where} ORDER BY {$order} LIMIT " . MF_NETWORK_CANDIDATES);
    $st->execute($params);
    $ids = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    if ($f['sort'] === 'mutual') {
        $mutual = mfNetworkMutualCounts($pdo, $viewerId);
        $pos = array_flip($ids);
        usort($ids, static fn($a, $b) => [($mutual[$b] ?? 0), $pos[$a]] <=> [($mutual[$a] ?? 0), $pos[$b]]);
    }
    return ['ids' => $ids];
}

/** Варианты для каждого фильтра с числом людей при остальных выбранных фильтрах. */
function mfNetworkFacets(PDO $pdo, int $viewerId, array $f, array $userCols, string $roleFilter): array
{
    $facets = [];
    $lim = MF_NETWORK_FACET_LIMIT;
    foreach (MF_NETWORK_FIELDS as $col) {
        if (!in_array($col, $userCols, true)) continue;
        [$where, $params] = mfNetworkWhere($pdo, $viewerId, $f, $userCols, $roleFilter, $col);
        $where .= ($where === '' ? 'WHERE ' : ' AND ') . "u.{$col} IS NOT NULL AND u.{$col} <> ''";
        $st = $pdo->prepare("SELECT u.{$col} AS v, COUNT(*) AS c FROM users u {$where} GROUP BY u.{$col} ORDER BY c DESC, v ASC LIMIT {$lim}");
        $st->execute($params);
        $facets[$col] = mfNetworkKeepSelected(array_map(static fn($r) => ['value' => $r['v'], 'count' => (int)$r['c']], $st->fetchAll(PDO::FETCH_ASSOC)), $f['fields'][$col] ?? '');
    }

    $sources = [];
    foreach (['interest1', 'interest2', 'interest3'] as $c) {
        if (in_array($c, $userCols, true)) $sources[] = "SELECT id AS uid, {$c} AS name FROM users WHERE {$c} IS NOT NULL AND {$c} <> ''";
    }
    if (mfNetworkHasInterestsTable($pdo)) $sources[] = "SELECT user_id AS uid, interest_name AS name FROM user_interests WHERE interest_name <> ''";
    if ($sources) {
        [$where, $params] = mfNetworkWhere($pdo, $viewerId, $f, $userCols, $roleFilter, 'interest');
        $st = $pdo->prepare("SELECT t.name AS v, COUNT(DISTINCT t.uid) AS c FROM (" . implode(' UNION ', $sources) . ") t
            JOIN users u ON u.id = t.uid {$where} GROUP BY t.name ORDER BY c DESC, v ASC LIMIT {$lim}");
        $st->execute($params);
        $facets['interest'] = mfNetworkKeepSelected(array_map(static fn($r) => ['value' => $r['v'], 'count' => (int)$r['c']], $st->fetchAll(PDO::FETCH_ASSOC)), $f['interest']);
    }

    if (in_array('last_seen', $userCols, true)) {
        $facets['active'] = [];
        foreach (MF_NETWORK_ACTIVE_DAYS as $days) {
            [$where, $params] = mfNetworkWhere($pdo, $viewerId, array_merge($f, ['active' => $days]), $userCols, $roleFilter);
            $st = $pdo->prepare("SELECT COUNT(*) FROM users u {$where}");
            $st->execute($params);
            $facets['active'][] = ['value' => (string)$days, 'count' => (int)$st->fetchColumn()];
        }
    }
    [$where, $params] = mfNetworkWhere($pdo, $viewerId, array_merge($f, ['mutual' => true]), $userCols, $roleFilter);
    $st = $pdo->prepare("SELECT COUNT(*) FROM users u {$where}");
    $st->execute($params);
    $facets['mutual'] = (int)$st->fetchColumn();
    return $facets;
}

/** Выбранное значение остаётся в списке, даже если после других фильтров людей с ним нет. */
function mfNetworkKeepSelected(array $options, string $selected): array
{
    if ($selected === '') return $options;
    foreach ($options as $o) if ((string)$o['value'] === $selected) return $options;
    $options[] = ['value' => $selected, 'count' => 0];
    return $options;
}
