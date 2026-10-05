<?php
/**
 * growth_content.php — конвейер контента блока 1.
 *
 * Кандидат проходит G1–G7 и сразу публикуется со статусом probation
 * (вес ответа 0.5). Ручной очереди нет.
 *
 *   php api/growth_content.php block1              фикстура, затем одна попытка Groq
 *   php api/growth_content.php block1 --fixture    только фикстура, без LLM
 *   php api/growth_content.php block1 --llm        фикстура закрывает пробелы, если модель молчит
 *
 * Ночью на сервере (cron не ставим этим коммитом):
 *   php /var/www/html/mendflow/api/growth_content.php block1
 */

require_once __DIR__ . '/growth_quality_lib.php';
require_once __DIR__ . '/growth_sources_lib.php';
require_once __DIR__ . '/growth_block1_lib.php';
require_once __DIR__ . '/growth_study_lib.php';
require_once __DIR__ . '/growth_blocks_2_6.php';
require_once __DIR__ . '/growth_blocks_7_10.php';
require_once __DIR__ . '/growth_blocks_11_13.php';
require_once __DIR__ . '/growth_schema_lib.php';
require_once __DIR__ . '/growth_seed_lib.php';
require_once __DIR__ . '/llm_lib.php';

/**
 * Промпт генерации. Версия пишется в кандидата.
 *
 * @return list<array{role:string,content:string}>
 */
function growthContentPromptMessages(string $topicName, string $sourceTitle, string $sourceText): array
{
    $glossary = [];
    foreach (growthContentGlossary() as $en => $ru) {
        $glossary[] = $en . ' → ' . $ru;
    }
    $system = 'Ты готовишь учебную карточку на русском для курса продакт-менеджмента. '
        . 'Ответь одним JSON-объектом без пояснений. Версия промпта ' . GROWTH_CONTENT_PROMPT_VERSION . '. '
        . 'Глоссарий: ' . implode('; ', $glossary) . '. '
        . 'Поля concept: name, problem, concept, example, typical_mistake. '
        . 'Поля evidence: те же ключи, значения — точные подстроки источника, не пересказ. '
        . 'Поля quiz: prompt, options[{id,text,correct}], evidence.prompt, evidence.key. '
        . 'Ровно один correct=true. Варианты близкой длины, без «все перечисленное». '
        . 'critic и cross.scores: relevance, clarity, single_key, distractors, no_length_cue, bloom — числа 1–5. '
        . 'cross.key_agrees: true, только если ключ следует из цитаты. '
        . 'blind_answers: два id слепого ответа.';
    $user = "Тема: {$topicName}\nИсточник «{$sourceTitle}»:\n{$sourceText}";
    return [
        ['role' => 'system', 'content' => $system],
        ['role' => 'user', 'content' => $user],
    ];
}

function growthContentSourceId(PDO $pdo, string $code): int
{
    $st = $pdo->prepare('SELECT id FROM pd_sources WHERE code = ?');
    $st->execute([$code]);
    $id = $st->fetchColumn();
    if (!$id) {
        throw new RuntimeException('В реестре нет источника ' . $code);
    }
    return (int)$id;
}

/** Кладёт документ. Для link_only и summary_link полный текст в базе не остаётся. */
function growthContentUpsertDoc(PDO $pdo, int $sourceId, array $doc, string $usageMode): int
{
    $url = (string)$doc['url'];
    $text = (string)$doc['text'];
    $stored = growthStoredSourceText($usageMode, $text);
    $hash = growthContentHash($text);
    $sim = growthSimhash($text);
    $sel = $pdo->prepare('SELECT id FROM pd_source_docs WHERE canonical_url = ?');
    $sel->execute([$url]);
    $id = $sel->fetchColumn();
    if ($id) {
        $pdo->prepare(
            'UPDATE pd_source_docs
             SET source_id=?, url=?, title=?, lang=?, fetched_at=NOW(), http_status=200,
                 content_hash=?, simhash=?, raw_text=?
             WHERE id=?'
        )->execute([$sourceId, $url, $doc['title'], $doc['lang'] ?? null, $hash, $sim, $stored, (int)$id]);
        return (int)$id;
    }
    $pdo->prepare(
        'INSERT INTO pd_source_docs
            (source_id, url, canonical_url, title, lang, fetched_at, http_status, content_hash, simhash, raw_text)
         VALUES (?, ?, ?, ?, ?, NOW(), 200, ?, ?, ?)'
    )->execute([$sourceId, $url, $url, $doc['title'], $doc['lang'] ?? null, $hash, $sim, $stored]);
    return (int)$pdo->lastInsertId();
}

/** @return array<string,int> ключ документа → id */
function growthContentStoreBlock1Docs(PDO $pdo): array
{
    $sourceId = growthContentSourceId($pdo, 'wikipedia');
    $ids = [];
    foreach (growthBlock1Sources() as $key => $doc) {
        $ids[$key] = growthContentUpsertDoc($pdo, $sourceId, $doc, 'verbatim');
    }
    return $ids;
}

function growthContentTopic(PDO $pdo, string $code): ?array
{
    $st = $pdo->prepare(
        'SELECT t.id AS topic_id, t.skill_id
         FROM pd_topics t JOIN pd_skills s ON s.id = t.skill_id
         WHERE s.code = ?'
    );
    $st->execute([$code]);
    $row = $st->fetch();
    return $row ? ['topic_id' => (int)$row['topic_id'], 'skill_id' => (int)$row['skill_id']] : null;
}

/** Уже опубликованный материал с тем же устойчивым ключом. */
function growthContentFindPublished(PDO $pdo, array $candidate): ?array
{
    $payload = $candidate['payload'];
    $target = $candidate['target'];
    if ($target === 'concept') {
        $st = $pdo->prepare(
            'SELECT c.id FROM pd_concepts c JOIN pd_skills s ON s.id = c.skill_id WHERE s.code = ?'
        );
        $st->execute([$payload['code']]);
    } elseif ($target === 'rubric') {
        $st = $pdo->prepare('SELECT id FROM pd_rubrics WHERE code = ?');
        $st->execute([$payload['code']]);
    } elseif ($target === 'item') {
        $st = $pdo->prepare('SELECT id FROM pd_items WHERE prompt = ? LIMIT 1');
        $st->execute([$payload['prompt']]);
    } elseif ($target === 'case') {
        $st = $pdo->prepare('SELECT id FROM pd_cases WHERE source_url = ? AND what_went_wrong = ? LIMIT 1');
        $st->execute([$candidate['source_url'], $payload['what_went_wrong']]);
    } else {
        return null;
    }
    $id = $st->fetchColumn();
    return $id ? ['entity' => $target === 'item' ? 'item' : $target, 'id' => (int)$id] : null;
}

function growthContentInsertCandidate(PDO $pdo, array $candidate, int $topicId, int $docId, array $evaluation, string $provider, string $model): int
{
    $status = $evaluation['passed'] ? 'passed' : 'rejected';
    $pdo->prepare(
        'INSERT INTO pd_content_candidates
            (source_doc_id, topic_id, target, payload, evidence, llm_provider, llm_model, prompt_version,
             quality_score, status, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())'
    )->execute([
        $docId,
        $topicId,
        $candidate['target'] === 'rubric' ? 'rubric' : $candidate['target'],
        json_encode($candidate['payload'], JSON_UNESCAPED_UNICODE),
        json_encode($candidate['evidence'], JSON_UNESCAPED_UNICODE),
        $provider,
        $model,
        $candidate['prompt_version'] ?? GROWTH_CONTENT_PROMPT_VERSION,
        $evaluation['quality_score'],
        $status,
    ]);
    $id = (int)$pdo->lastInsertId();
    $ins = $pdo->prepare(
        'INSERT INTO pd_quality_checks (candidate_id, gate, checker_model, scores, passed, reason)
         VALUES (?, ?, ?, ?, ?, ?)'
    );
    foreach ($evaluation['checks'] as $check) {
        $ins->execute([
            $id,
            $check['gate'],
            $check['gate'] === 'G3' || $check['gate'] === 'G4' || $check['gate'] === 'G5' ? $model : 'code',
            $check['scores'] ? json_encode($check['scores'], JSON_UNESCAPED_UNICODE) : null,
            $check['passed'] ? 1 : 0,
            $check['reason'],
        ]);
    }
    return $id;
}

function growthContentLog(PDO $pdo, string $entity, int $entityId, int $candidateId, int $docId, array $diff): void
{
    $pdo->prepare(
        'INSERT INTO pd_library_log (actor_id, entity, entity_id, action, candidate_id, source_doc_id, diff)
         VALUES (NULL, ?, ?, \'create\', ?, ?, ?)'
    )->execute([$entity, $entityId, $candidateId, $docId, json_encode($diff, JSON_UNESCAPED_UNICODE)]);
}

function growthContentMarkPublished(PDO $pdo, int $candidateId, string $entity, int $entityId): void
{
    $pdo->prepare(
        "UPDATE pd_content_candidates
         SET status = 'published', published_entity = ?, published_id = ?, decided_at = NOW()
         WHERE id = ?"
    )->execute([$entity, $entityId, $candidateId]);
}

/** @return array{entity:string,id:int} */
function growthContentWriteEntity(PDO $pdo, array $candidate, int $candidateId, int $docId, array $topic): array
{
    $payload = $candidate['payload'];
    $attr = [
        $docId,
        $candidateId,
        $candidate['source_url'],
        $candidate['license_code'],
        $candidate['derivation'],
        $candidate['attribution_text'],
    ];
    if ($candidate['target'] === 'concept') {
        $roleSt = $pdo->prepare('SELECT role_id FROM pd_skills WHERE id = ?');
        $roleSt->execute([$topic['skill_id']]);
        $roleId = $roleSt->fetchColumn();
        $layer = in_array(($payload['layer'] ?? 'pro'), ['pro', 'soft', 'meta'], true) ? $payload['layer'] : 'pro';
        $skillId = growthSeedUpsert(
            $pdo,
            'INSERT INTO pd_skills (role_id, parent_id, code, layer, importance, name_ru) VALUES (?, ?, ?, ?, 0.75, ?)',
            [$roleId !== false ? (int)$roleId : null, $topic['skill_id'], $payload['code'], $layer, $payload['name']]
        );
        $conceptId = growthSeedUpsert(
            $pdo,
            'INSERT INTO pd_concepts
                (topic_id, skill_id, ord, problem, concept, example, typical_mistake, status,
                 source_doc_id, candidate_id, source_url, license_code, derivation, attribution_text)
             VALUES (?, ?, ?, ?, ?, ?, ?, \'probation\', ?, ?, ?, ?, ?, ?)',
            [
                $topic['topic_id'], $skillId, (int)($payload['ord'] ?? 1), $payload['problem'], $payload['concept'],
                $payload['example'], $payload['typical_mistake'], ...$attr,
            ]
        );
        return ['entity' => 'concept', 'id' => $conceptId];
    }
    if ($candidate['target'] === 'rubric') {
        $criteria = [];
        foreach ($payload['anchors'] as $anchor) {
            $criteria[$anchor['criterion']][(string)$anchor['level']] = $anchor['answer_text'];
        }
        $rubricId = growthSeedUpsert(
            $pdo,
            'INSERT INTO pd_rubrics (code, title, criteria) VALUES (?, ?, ?)',
            [$payload['code'], $payload['title'], json_encode($criteria, JSON_UNESCAPED_UNICODE)]
        );
        $pdo->prepare('DELETE FROM pd_rubric_anchors WHERE rubric_id = ?')->execute([$rubricId]);
        $anchor = $pdo->prepare(
            'INSERT INTO pd_rubric_anchors (rubric_id, criterion, level, answer_text) VALUES (?, ?, ?, ?)'
        );
        foreach ($payload['anchors'] as $a) {
            $anchor->execute([$rubricId, $a['criterion'], (int)$a['level'], $a['answer_text']]);
        }
        return ['entity' => 'rubric', 'id' => $rubricId];
    }
    if ($candidate['target'] === 'item') {
        $skillId = $topic['skill_id'];
        $conceptId = null;
        if (!empty($payload['concept_code'])) {
            $st = $pdo->prepare(
                'SELECT c.id, c.skill_id FROM pd_concepts c JOIN pd_skills s ON s.id = c.skill_id WHERE s.code = ?'
            );
            $st->execute([$payload['concept_code']]);
            $link = $st->fetch();
            if ($link) {
                $conceptId = (int)$link['id'];
                $skillId = (int)$link['skill_id'];
            }
        }
        $rubricId = null;
        $pdo->prepare(
            'INSERT INTO pd_items
                (skill_id, concept_id, rubric_id, type, prompt, payload, difficulty_elo, bloom_level,
                 status, origin, est_minutes, source_doc_id, candidate_id, source_url, license_code,
                 derivation, attribution_text)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, \'probation\', \'llm\', 2, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $skillId,
            $conceptId,
            $rubricId,
            $payload['type'] ?? 'quiz',
            $payload['prompt'],
            json_encode(['options' => $payload['options'] ?? []], JSON_UNESCAPED_UNICODE),
            (float)($payload['difficulty_elo'] ?? 0),
            (int)($payload['bloom_level'] ?? 1),
            ...$attr,
        ]);
        return ['entity' => 'item', 'id' => (int)$pdo->lastInsertId()];
    }
    $hash = growthContentHash((string)($candidate['source_text'] ?? ''));
    $pdo->prepare(
        'INSERT INTO pd_cases
            (topic_id, context, problem, method, result, what_went_wrong, source_url, source_checked_at,
             source_hash_at_import, status, source_doc_id, candidate_id, license_code, derivation, attribution_text)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, \'probation\', ?, ?, ?, ?, ?)'
    )->execute([
        $topic['topic_id'],
        $payload['context'], $payload['problem'], $payload['method'], $payload['result'], $payload['what_went_wrong'],
        $candidate['source_url'],
        $hash,
        $docId, $candidateId, $candidate['license_code'], $candidate['derivation'], $candidate['attribution_text'],
    ]);
    return ['entity' => 'case', 'id' => (int)$pdo->lastInsertId()];
}

/**
 * @param array<string,mixed> $candidate уже с лицензией и source_url
 * @param list<array{hash:string,simhash:int}> $existing
 * @return array{status:string,reason:string,entity:?string,id:?int}
 */
function growthContentPublishCandidate(
    PDO $pdo,
    array $candidate,
    int $docId,
    string $sourceText,
    array &$existing,
    string $provider,
    string $model
): array {
    $known = growthContentFindPublished($pdo, $candidate);
    if ($known) {
        return ['status' => 'skipped', 'reason' => 'уже опубликовано', 'entity' => $known['entity'], 'id' => $known['id']];
    }
    $topic = growthContentTopic($pdo, (string)$candidate['topic_code']);
    if (!$topic) {
        return ['status' => 'rejected', 'reason' => 'нет темы ' . $candidate['topic_code'], 'entity' => null, 'id' => null];
    }
    $candidate['source_text'] = $sourceText;
    $evaluation = growthQualityEvaluate($candidate, $sourceText, $existing);
    if (!$evaluation['passed'] && growthQualityOnlyG3Failed($evaluation) && !empty($candidate['rework_critic'])) {
        $candidate['critic'] = $candidate['rework_critic'];
        $evaluation = growthQualityEvaluate($candidate, $sourceText, $existing);
    }
    $candidateId = growthContentInsertCandidate($pdo, $candidate, $topic['topic_id'], $docId, $evaluation, $provider, $model);
    if (!$evaluation['passed']) {
        return [
            'status' => 'rejected',
            'reason' => growthQualityFailedReason($evaluation),
            'entity' => null,
            'id' => null,
        ];
    }
    $written = growthContentWriteEntity($pdo, $candidate, $candidateId, $docId, $topic);
    growthContentMarkPublished($pdo, $candidateId, $written['entity'], $written['id']);
    growthContentLog($pdo, $written['entity'], $written['id'], $candidateId, $docId, [
        'target' => $candidate['target'],
        'status' => 'probation',
    ]);
    $text = growthPayloadStrings($candidate['payload']);
    $existing[] = ['hash' => growthContentHash($text), 'simhash' => growthSimhash($text)];
    return ['status' => 'published', 'reason' => '', 'entity' => $written['entity'], 'id' => $written['id']];
}

/**
 * @param list<array<string,mixed>> $candidates
 * @return array{published:int,rejected:int,skipped:int,items:list<array>}
 */
function growthContentPrepareCandidate(array $candidate, array $sources): array
{
    if (!empty($candidate['source_url']) && !empty($candidate['attribution_text'])) {
        $candidate['url_ok'] = $candidate['url_ok'] ?? true;
        $candidate['usage_mode'] = $candidate['usage_mode'] ?? 'verbatim';
        $candidate['prompt_version'] = $candidate['prompt_version'] ?? GROWTH_CONTENT_PROMPT_VERSION;
        return $candidate;
    }
    return growthBlock1Prepare($candidate, $sources);
}

/** @return array<string,int> */
function growthContentStoreDocs(PDO $pdo, array $sources): array
{
    $ids = [];
    foreach ($sources as $key => $doc) {
        $code = (string)($doc['registry'] ?? 'wikipedia');
        $mode = (string)($doc['usage_mode'] ?? 'verbatim');
        $ids[$key] = growthContentUpsertDoc($pdo, growthContentSourceId($pdo, $code), $doc, $mode);
    }
    return $ids;
}

function growthContentPublishMany(PDO $pdo, array $candidates, array $docIds, string $provider, string $model, ?array $sources = null): array
{
    $sources ??= growthBlock1Sources();
    $existing = [];
    $out = ['published' => 0, 'rejected' => 0, 'skipped' => 0, 'items' => []];
    foreach ($candidates as $candidate) {
        $prepared = growthContentPrepareCandidate($candidate, $sources);
        $key = (string)$prepared['source_key'];
        $doc = $sources[$key];
        $docId = $docIds[$key] ?? null;
        if (!$docId) {
            $out['rejected']++;
            $out['items'][] = ['status' => 'rejected', 'reason' => 'документ не сохранён', 'target' => $prepared['target']];
            continue;
        }
        $result = growthContentPublishCandidate($pdo, $prepared, $docId, $doc['text'], $existing, $provider, $model);
        $out[$result['status']]++;
        $out['items'][] = $result + ['target' => $prepared['target']];
    }
    return $out;
}

/**
 * Одна попытка Groq: карточка и вопрос по русскому вступлению о менеджере по продукту.
 * Не бросает наружу — при отказе квоты блок остаётся на фикстуре.
 *
 * @return array{ok:bool,note:string,published?:int,rejected?:int}
 */
function growthContentLlmSample(PDO $pdo, array $docIds): array
{
    if (!llmIsConfigured()) {
        return ['ok' => false, 'note' => llmNotConfiguredMessage()];
    }
    $sources = growthBlock1Sources();
    $doc = $sources['wiki_ru_pm'];
    $messages = growthContentPromptMessages(
        'Кто такой PM и чем отличается от проджекта и владельца продукта',
        $doc['title'],
        $doc['text']
    );
    try {
        $raw = llmChat($messages, 0.2, 1800, [
            'json_mode' => true,
            'purpose' => 'generate',
            'cache_key' => llmCacheKey('generate-block1', $doc['text']),
        ]);
    } catch (LlmNotConfiguredException $e) {
        return ['ok' => false, 'note' => $e->getMessage()];
    } catch (LlmQuotaException $e) {
        return ['ok' => false, 'note' => 'Квота бесплатного ИИ исчерпана, блок собран фикстурой'];
    } catch (Throwable $e) {
        return ['ok' => false, 'note' => $e->getMessage()];
    }
    $parsed = llmParseJson($raw);
    if (!is_array($parsed) || empty($parsed['concept']) || !is_array($parsed['concept'])) {
        return ['ok' => false, 'note' => 'Модель не вернула карточку в JSON'];
    }
    $c = $parsed['concept'];
    $candidate = [
        'target' => 'concept',
        'topic_code' => 'pm.b01.pm_role',
        'source_key' => 'wiki_ru_pm',
        'payload' => [
            'code' => 'pm.b01.pm_role.llm',
            'name' => (string)($c['name'] ?? 'Карточка модели'),
            'problem' => (string)($c['problem'] ?? ''),
            'concept' => (string)($c['concept'] ?? ''),
            'example' => (string)($c['example'] ?? ''),
            'typical_mistake' => (string)($c['typical_mistake'] ?? ''),
        ],
        'evidence' => is_array($c['evidence'] ?? null) ? $c['evidence'] : [],
        'derivation' => 'summary',
        'critic' => is_array($parsed['critic'] ?? null) ? $parsed['critic'] : null,
        'cross' => is_array($parsed['cross'] ?? null) ? $parsed['cross'] : null,
    ];
    $provider = llmPrimaryProvider();
    $result = growthContentPublishMany($pdo, [$candidate], $docIds, $provider, llmProviderModel($provider));
    $row = $result['items'][0] ?? ['status' => 'rejected', 'reason' => 'пусто'];
    return [
        'ok' => ($row['status'] ?? '') === 'published',
        'note' => ($row['status'] ?? '') === 'published'
            ? 'Модель добавила карточку, ворота пройдены'
            : 'Ответ модели не прошёл ворота: ' . ($row['reason'] ?? ''),
        'published' => $result['published'],
        'rejected' => $result['rejected'],
    ];
}

/**
 * @return array{sources:int,docs:int,published:int,rejected:int,skipped:int,llm:array}
 */
function growthContentRunBlock1(PDO $pdo, array $opts = []): array
{
    $mode = (string)($opts['mode'] ?? 'auto');
    ensureGrowthSchema($pdo);
    ensureGrowthSeed($pdo);
    $sources = growthContentSeedSources($pdo);
    $docIds = growthContentStoreBlock1Docs($pdo);
    $published = growthContentPublishMany(
        $pdo,
        growthBlock1Candidates(),
        $docIds,
        'fixture',
        'deterministic'
    );
    $llm = ['ok' => false, 'note' => 'запуск без модели'];
    if ($mode !== 'fixture') {
        $llm = growthContentLlmSample($pdo, $docIds);
    }
    return [
        'sources' => $sources,
        'docs' => count($docIds),
        'published' => $published['published'],
        'rejected' => $published['rejected'],
        'skipped' => $published['skipped'],
        'items' => $published['items'],
        'llm' => $llm,
    ];
}

/**
 * @param array{sources:array,candidates:list<array>} $pack
 * @return array{docs:int,published:int,rejected:int,skipped:int,items:list<array>,llm:array}
 */
function growthContentRunPack(PDO $pdo, array $pack, array $opts = []): array
{
    ensureGrowthSchema($pdo);
    ensureGrowthSeed($pdo);
    growthContentSeedSources($pdo);
    $docIds = growthContentStoreDocs($pdo, $pack['sources']);
    $published = growthContentPublishMany($pdo, $pack['candidates'], $docIds, 'fixture', 'deterministic', $pack['sources']);
    $llm = $opts['llm'] ?? ['ok' => false, 'note' => 'запуск без модели'];
    return [
        'docs' => count($docIds),
        'published' => $published['published'],
        'rejected' => $published['rejected'],
        'skipped' => $published['skipped'],
        'items' => $published['items'],
        'llm' => $llm,
    ];
}

/**
 * Одна попытка Groq на конспекте интервью. Если цитаты не проходят G1, фикстура уже в базе.
 *
 * @return array{ok:bool,note:string}
 */
function growthContentLlmSampleBlocks26(PDO $pdo, array $docIds): array
{
    if (!llmIsConfigured()) {
        return ['ok' => false, 'note' => llmNotConfiguredMessage()];
    }
    $pack = growthBlocks26Pack();
    $key = 'note_pm.b02.interviews';
    $doc = $pack['sources'][$key];
    $messages = growthContentPromptMessages('Проблемное интервью', $doc['title'], $doc['text']);
    try {
        $raw = llmChat($messages, 0.2, 1200, [
            'json_mode' => true,
            'purpose' => 'generate',
            'cache_key' => llmCacheKey('generate-blocks26', $doc['text']),
        ]);
    } catch (LlmNotConfiguredException $e) {
        return ['ok' => false, 'note' => $e->getMessage()];
    } catch (LlmQuotaException $e) {
        return ['ok' => false, 'note' => 'Квота бесплатного ИИ исчерпана, блоки собраны фикстурой'];
    } catch (Throwable $e) {
        return ['ok' => false, 'note' => $e->getMessage()];
    }
    $parsed = llmParseJson($raw);
    if (!is_array($parsed) || empty($parsed['concept']) || !is_array($parsed['concept'])) {
        return ['ok' => false, 'note' => 'Модель не вернула карточку, блоки остаются на фикстуре'];
    }
    $c = $parsed['concept'];
    $candidate = [
        'target' => 'concept',
        'topic_code' => 'pm.b02.interviews',
        'source_key' => $key,
        'source_url' => $doc['url'],
        'license_code' => 'CC-BY-SA-4.0',
        'usage_mode' => 'verbatim',
        'derivation' => 'summary',
        'attribution_text' => growthStudyAttribution($doc['title'], $doc['url']),
        'url_ok' => true,
        'payload' => [
            'code' => 'pm.b02.interviews.llm',
            'name' => (string)($c['name'] ?? 'Карточка модели'),
            'problem' => (string)($c['problem'] ?? ''),
            'concept' => (string)($c['concept'] ?? ''),
            'example' => (string)($c['example'] ?? ''),
            'typical_mistake' => (string)($c['typical_mistake'] ?? ''),
            'ord' => 2,
            'layer' => 'pro',
        ],
        'evidence' => is_array($c['evidence'] ?? null) ? $c['evidence'] : (is_array($parsed['evidence'] ?? null) ? $parsed['evidence'] : []),
        'critic' => is_array($parsed['critic'] ?? null) ? $parsed['critic'] : null,
        'cross' => is_array($parsed['cross'] ?? null) ? $parsed['cross'] : null,
    ];
    $provider = llmPrimaryProvider();
    $result = growthContentPublishMany($pdo, [$candidate], $docIds, $provider, llmProviderModel($provider), $pack['sources']);
    $row = $result['items'][0] ?? ['status' => 'rejected', 'reason' => 'пусто'];
    return [
        'ok' => ($row['status'] ?? '') === 'published',
        'note' => ($row['status'] ?? '') === 'published'
            ? 'Модель добавила карточку, ворота пройдены'
            : 'Ответ модели не прошёл ворота, фикстура на месте: ' . ($row['reason'] ?? ''),
    ];
}

function growthContentRunBlocks26(PDO $pdo, array $opts = []): array
{
    $pack = growthBlocks26Pack();
    $mode = (string)($opts['mode'] ?? 'fixture');
    $result = growthContentRunPack($pdo, $pack, ['llm' => ['ok' => false, 'note' => 'запуск без модели']]);
    if ($mode !== 'fixture') {
        $docIds = [];
        foreach ($pack['sources'] as $key => $doc) {
            $sel = $pdo->prepare('SELECT id FROM pd_source_docs WHERE canonical_url = ?');
            $sel->execute([$doc['url']]);
            $id = $sel->fetchColumn();
            if ($id) {
                $docIds[$key] = (int)$id;
            }
        }
        $result['llm'] = growthContentLlmSampleBlocks26($pdo, $docIds);
    }
    return $result;
}

function growthContentRunBlocks710(PDO $pdo, array $opts = []): array
{
    $pack = growthBlocks710Pack();
    return growthContentRunPack($pdo, $pack, [
        'llm' => ['ok' => false, 'note' => 'блоки 7–10 и soft skills собраны фикстурой, без вызова модели'],
    ]);
}

function growthContentRunBlocks1113(PDO $pdo, array $opts = []): array
{
    $pack = growthBlocks1113Pack();
    return growthContentRunPack($pdo, $pack, [
        'llm' => ['ok' => false, 'note' => 'блоки 11–13 собраны фикстурой, без вызова модели'],
    ]);
}

function growthContentCli(array $argv): void
{
    global $pdo;
    require_once __DIR__ . '/db.php';
    $mode = 'auto';
    $command = 'block1';
    foreach (array_slice($argv, 1) as $arg) {
        if ($arg === '--fixture') {
            $mode = 'fixture';
        } elseif ($arg === '--llm' || $arg === '--auto') {
            $mode = 'auto';
        } elseif ($arg === 'block1' || $arg === 'blocks2-6' || $arg === 'blocks7-10' || $arg === 'blocks11-13') {
            $command = $arg;
        } else {
            fwrite(STDERR, "Неизвестный аргумент {$arg}\n");
            exit(2);
        }
    }
    if ($command === 'blocks2-6') {
        $result = growthContentRunBlocks26($pdo, ['mode' => $mode]);
        $label = 'блоков 2–6';
    } elseif ($command === 'blocks7-10') {
        $result = growthContentRunBlocks710($pdo, ['mode' => $mode]);
        $label = 'блоков 7–10 и soft skills';
    } elseif ($command === 'blocks11-13') {
        $result = growthContentRunBlocks1113($pdo, ['mode' => $mode]);
        $label = 'блоков 11–13';
    } else {
        $result = growthContentRunBlock1($pdo, ['mode' => $mode]);
        $label = 'блока 1';
    }
    $llm = $result['llm'];
    echo 'Документов ' . $label . ': ' . $result['docs'] . "\n";
    echo "Опубликовано: {$result['published']}, отклонено: {$result['rejected']}, уже было: {$result['skipped']}\n";
    echo 'ИИ: ' . $llm['note'] . "\n";
    foreach ($result['items'] as $item) {
        if ($item['status'] === 'rejected') {
            echo '  отклонено ' . ($item['target'] ?? '') . ' — ' . $item['reason'] . "\n";
        }
    }
    exit($result['rejected'] > 0 ? 1 : 0);
}

if (PHP_SAPI === 'cli' && isset($argv[0]) && realpath($argv[0]) === __FILE__) {
    growthContentCli($argv);
}
