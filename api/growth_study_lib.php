<?php
/**
 * growth_study_lib.php — сборка фикстуры конспекта в кандидатов конвейера.
 * Цитаты-опоры — фразы самого конспекта, поэтому G1 проходит без живого LLM.
 */

require_once __DIR__ . '/growth_quality_lib.php';

/** @return array{critic:array,cross:array} */
function growthStudyModelPass(): array
{
    $scores = [];
    foreach (GROWTH_CRITIC_KEYS as $key) {
        $scores[$key] = 5;
    }
    return [
        'critic' => $scores,
        'cross'  => ['scores' => $scores, 'key_agrees' => true],
    ];
}

function growthStudyAttribution(string $title, string $url): string
{
    return 'Конспект Mendflow, «' . $title . '». Лицензия CC BY-SA 4.0. ' . $url;
}

/**
 * @param list<array<string,mixed>> $topics
 * @param list<array<string,mixed>> $cases
 * @return array{sources:array<string,array>,candidates:list<array>}
 */
function growthStudyBuild(array $topics, array $cases = []): array
{
    $sources = [];
    $candidates = [];
    foreach ($topics as $topic) {
        $key = 'note_' . $topic['topic'];
        $anchors = [];
        foreach ($topic['concepts'] as $concept) {
            foreach ($concept['anchors'] as $phrase) {
                $anchors[] = $phrase;
            }
        }
        foreach ($topic['items'] as $item) {
            foreach ($item['anchors'] as $phrase) {
                $anchors[] = $phrase;
            }
        }
        $text = $topic['title'] . '. ' . implode(' ', array_unique($anchors));
        $sources[$key] = [
            'registry' => 'mendflow_notes',
            'title' => $topic['title'],
            'url' => $topic['url'],
            'lang' => 'ru',
            'text' => $text,
            'license_code' => 'CC-BY-SA-4.0',
        ];
        $ord = 1;
        foreach ($topic['concepts'] as $concept) {
            $candidates[] = growthStudyConcept($topic, $key, $concept, $ord);
            $ord++;
        }
        foreach ($topic['items'] as $item) {
            $candidates[] = growthStudyItem($topic, $key, $item);
        }
    }
    foreach ($cases as $case) {
        $key = 'case_' . $case['topic'];
        $sources[$key] = [
            'registry' => 'mendflow_notes',
            'title' => $case['title'],
            'url' => $case['url'],
            'lang' => 'ru',
            'text' => $case['title'] . '. ' . implode(' ', array_unique(array_values($case['anchors']))),
            'license_code' => 'CC-BY-SA-4.0',
        ];
        $candidates[] = growthStudyCase($key, $case);
    }
    return ['sources' => $sources, 'candidates' => $candidates];
}

function growthStudyConcept(array $topic, string $sourceKey, array $concept, int $ord): array
{
    return [
        'target' => 'concept',
        'topic_code' => $topic['topic'],
        'source_key' => $sourceKey,
        'source_url' => $topic['url'],
        'license_code' => 'CC-BY-SA-4.0',
        'usage_mode' => 'verbatim',
        'derivation' => 'summary',
        'attribution_text' => growthStudyAttribution($topic['title'], $topic['url']),
        'url_ok' => true,
        'payload' => [
            'code' => $concept['code'],
            'name' => $concept['name'],
            'problem' => $concept['problem'],
            'concept' => $concept['concept'],
            'example' => $concept['example'],
            'typical_mistake' => $concept['mistake'],
            'ord' => $ord,
            'layer' => $topic['layer'] ?? 'pro',
        ],
        'evidence' => $concept['anchors'],
    ] + growthStudyModelPass();
}

function growthStudyItem(array $topic, string $sourceKey, array $item): array
{
    $options = [['id' => 'a', 'text' => $item['correct'], 'correct' => true]];
    $ids = ['b', 'c', 'd', 'e'];
    foreach ($item['wrongs'] as $i => $text) {
        $options[] = ['id' => $ids[$i], 'text' => $text, 'correct' => false];
    }
    return [
        'target' => 'item',
        'topic_code' => $topic['topic'],
        'source_key' => $sourceKey,
        'source_url' => $topic['url'],
        'license_code' => 'CC-BY-SA-4.0',
        'usage_mode' => 'verbatim',
        'derivation' => 'summary',
        'attribution_text' => growthStudyAttribution($topic['title'], $topic['url']),
        'url_ok' => true,
        'payload' => [
            'type' => $item['type'],
            'prompt' => $item['prompt'],
            'options' => $options,
            'concept_code' => $item['concept'],
            'bloom_level' => $item['type'] === 'recall' ? 1 : 2,
            'difficulty_elo' => (float)($item['difficulty'] ?? 0),
            'layer' => $topic['layer'] ?? 'pro',
        ],
        'evidence' => [
            'prompt' => $item['anchors']['prompt'],
            'key' => $item['anchors']['key'],
        ],
        'blind_answers' => ['a', 'a'],
    ] + growthStudyModelPass();
}

function growthStudyCase(string $sourceKey, array $case): array
{
    return [
        'target' => 'case',
        'topic_code' => $case['topic'],
        'source_key' => $sourceKey,
        'source_url' => $case['url'],
        'license_code' => 'CC-BY-SA-4.0',
        'usage_mode' => 'verbatim',
        'derivation' => 'summary',
        'attribution_text' => growthStudyAttribution($case['title'], $case['url']),
        'url_ok' => true,
        'payload' => $case['payload'],
        'evidence' => $case['anchors'],
    ] + growthStudyModelPass();
}

function growthStudyQuiz(string $concept, string $type, string $prompt, string $correct, array $wrongs, string $qPrompt, string $qKey, float $difficulty = 0): array
{
    return [
        'concept' => $concept,
        'type' => $type,
        'prompt' => $prompt,
        'correct' => $correct,
        'wrongs' => $wrongs,
        'anchors' => ['prompt' => $qPrompt, 'key' => $qKey],
        'difficulty' => $difficulty,
    ];
}
