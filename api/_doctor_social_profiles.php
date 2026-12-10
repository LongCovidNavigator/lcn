<?php

require_once __DIR__ . '/_lcn_db.php';

function lcnDoctorSocialProfiles($profiles): array {
    if (!is_array($profiles) || array_values($profiles) !== $profiles || count($profiles) > 10) {
        throw new InvalidArgumentException('Bitte gib höchstens zehn Social-Media-Profile an.');
    }
    $valid = [];
    foreach ($profiles as $profile) {
        $url = $profile['url'] ?? null;
        if (!is_string($url) || strlen($url) > 500 || !filter_var($url, FILTER_VALIDATE_URL)
            || !in_array(strtolower((string)parse_url($url, PHP_URL_SCHEME)), ['http', 'https'], true)
            || parse_url($url, PHP_URL_USER) !== null) {
            throw new InvalidArgumentException('Bitte prüfe die Web-Adresse des Social-Media-Profils.');
        }
        $valid[$url] ??= ['url' => $url];
    }
    return array_values($valid);
}

function lcnDoctorSocialProfilesFromPayload(string $payload): array {
    try {
        return lcnDoctorSocialProfiles(json_decode($payload, true)['social_profiles'] ?? []);
    } catch (InvalidArgumentException $error) {
        return [];
    }
}

function lcnApprovedDoctorSocialProfiles(PDO $pdo, int $doctorId): array {
    // Databases with merge history can also resolve links on former profiles.
    $doctorIds = lcnHasTable($pdo, 'catalog_merges') ? "
            SELECT CAST(? AS SIGNED)
            UNION DISTINCT
            SELECT m.source_id FROM catalog_merges m JOIN doctor_ids d ON m.target_id=d.id
            WHERE m.entity_type='doctor' AND m.source_id>0
        " : 'SELECT CAST(? AS SIGNED)';
    $query = $pdo->prepare("
        WITH RECURSIVE doctor_ids (id) AS ($doctorIds)
        SELECT s.payload FROM community_submissions s JOIN doctor_ids d ON s.approved_target_id=d.id
        WHERE s.entity_type='doctor' AND s.review_status='approved'
          AND JSON_CONTAINS_PATH(s.payload, 'one', '$.social_profiles')
        ORDER BY s.submission_id
    ");
    $query->execute([$doctorId]);
    $profiles = [];
    foreach ($query->fetchAll(PDO::FETCH_COLUMN) as $payload) {
        foreach (lcnDoctorSocialProfilesFromPayload($payload) as $profile) {
            $profiles[$profile['url']] ??= $profile;
        }
    }
    return array_values($profiles);
}
