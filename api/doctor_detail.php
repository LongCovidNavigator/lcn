<?php
require_once __DIR__ . '/_voting.php';
require_once __DIR__ . '/_catalog_redirect.php';
require_once __DIR__ . '/_doctor_hybrid.php';
require_once __DIR__ . '/_editorial_treatments.php';
require_once __DIR__ . '/_doctor_treatment_ratings.php';
require_once __DIR__ . '/_doctor_social_profiles.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');

function sendJson($payload, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function groupTermsByType($terms) {
    $grouped = [
        'specialty' => [],
        'badge' => [],
        'accessibility' => [],
        'other' => [],
    ];

    foreach ($terms as $term) {
        $type = $term['term_type'] ?? 'other';

        if (!array_key_exists($type, $grouped)) {
            $type = 'other';
        }

        $grouped[$type][] = $term;
    }

    return $grouped;
}

function groupTreatmentsByType($treatments) {
    $grouped = [];

    foreach ($treatments as $treatment) {
        $type = trim((string)($treatment['typ'] ?? ''));

        if ($type === '') {
            $type = 'Ohne Kategorie';
        }

        if (!array_key_exists($type, $grouped)) {
            $grouped[$type] = [];
        }

        $grouped[$type][] = $treatment;
    }

    return $grouped;
}

function buildTreatmentAnalysis($treatments) {
    $frequentVotesThreshold = 100;
    $treatmentCount = count($treatments);
    $profileLevel = 'none';
    $profileLabel = 'Kein Therapieprofil';

    if ($treatmentCount >= 50) {
        $profileLevel = 'exceptional';
        $profileLabel = 'Außergewöhnliches Profil';
    } elseif ($treatmentCount >= 20) {
        $profileLevel = 'pronounced';
        $profileLabel = 'Ausgeprägtes Profil';
    } elseif ($treatmentCount >= 10) {
        $profileLevel = 'extensive';
        $profileLabel = 'Umfangreiches Profil';
    } elseif ($treatmentCount >= 5) {
        $profileLevel = 'expanded';
        $profileLabel = 'Erweitertes Profil';
    } elseif ($treatmentCount >= 1) {
        $profileLevel = 'small';
        $profileLabel = 'Kleines Profil';
    }

    $areas = [];
    $highlyPositiveCount = 0;
    $frequentlyRatedCount = 0;
    $ratedTreatments = [];

    foreach ($treatments as $treatment) {
        $subcategory = trim((string)($treatment['unterkategorie'] ?? ''));
        $type = trim((string)($treatment['typ'] ?? ''));
        $areaName = $subcategory !== '' ? $subcategory : $type;

        if ($areaName !== '') {
            if (!isset($areas[$areaName])) {
                $areas[$areaName] = [];
            }
            $areas[$areaName][(string)$treatment['treat_id']] = true;
        }

        $totalVotes = (int)($treatment['total_votes'] ?? 0);
        if ($totalVotes <= 0) {
            continue;
        }

        $positiveRatio = (int)($treatment['positive_ratio'] ?? 0);
        if ($positiveRatio >= 70) {
            $highlyPositiveCount++;
        }
        if ($totalVotes >= $frequentVotesThreshold) {
            $frequentlyRatedCount++;
        }

        $ratedTreatments[] = [
            'treat_id' => (int)$treatment['treat_id'],
            'name' => (string)($treatment['behandlung'] ?? ''),
            'positive_ratio' => $positiveRatio,
            'total_votes' => $totalVotes,
        ];
    }

    $specialties = [];
    foreach ($areas as $name => $treatmentIds) {
        $areaTreatmentCount = count($treatmentIds);
        if ($areaTreatmentCount >= 5) {
            $specialties[] = [
                'name' => $name,
                'treatment_count' => $areaTreatmentCount,
            ];
        }
    }

    usort($specialties, function ($a, $b) {
        return $b['treatment_count'] <=> $a['treatment_count']
            ?: strcasecmp($a['name'], $b['name']);
    });

    $mostRatedTreatments = $ratedTreatments;
    usort($mostRatedTreatments, function ($a, $b) {
        return $b['total_votes'] <=> $a['total_votes']
            ?: $b['positive_ratio'] <=> $a['positive_ratio']
            ?: strcasecmp($a['name'], $b['name']);
    });

    usort($ratedTreatments, function ($a, $b) {
        return $b['positive_ratio'] <=> $a['positive_ratio']
            ?: $b['total_votes'] <=> $a['total_votes']
            ?: strcasecmp($a['name'], $b['name']);
    });

    return [
        'profile' => [
            'treatment_count' => $treatmentCount,
            'level' => $profileLevel,
            'label' => $profileLabel,
        ],
        'specialties' => $specialties,
        'specialty_count' => count($specialties),
        'versatile' => count($specialties) >= 3,
        'ratings' => [
            'highly_positive_count' => $highlyPositiveCount,
            'positive_threshold' => 70,
            'top_treatments' => array_slice($ratedTreatments, 0, 3),
            'frequently_rated_count' => $frequentlyRatedCount,
            'frequent_votes_threshold' => $frequentVotesThreshold,
            'most_rated_treatments' => array_slice($mostRatedTreatments, 0, 3),
        ],
    ];
}

try {
    $id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);
    if($id){$merged=lcnMergedCatalogId(lcnDoctorDatabase(),'doctor',(int)$id);if($merged!==(int)$id)sendJson(['ok'=>true,'merged_target_id'=>$merged]);}

    if (!$id || $id <= 0) {
        throw new InvalidArgumentException("Keine gültige Profil-ID übergeben.");
    }

    $pdo = lcnDoctorDatabase();
    $doctorSource = lcnDoctorSourceSql();

    $doctorSql = "
        SELECT
            results.*,

            CASE
                WHEN results.total_votes > 0
                THEN ROUND((results.pro / results.total_votes) * 100)
                ELSE 0
            END AS positive_ratio,

            CASE
                WHEN results.total_votes > 0
                THEN ROUND((results.neutral / results.total_votes) * 100)
                ELSE 0
            END AS neutral_ratio,

            CASE
                WHEN results.total_votes > 0
                THEN ROUND((results.contra / results.total_votes) * 100)
                ELSE 0
            END AS negative_ratio

        FROM (
            SELECT
                d.dr_id,
                d.dr_display_name,
                d.dr_type,
                d.dr_is_dr,
                d.dr_title_raw,
                d.dr_firstname,
                d.dr_lastname,
                d.dr_org_name,
                d.dr_website,
                d.dr_accepts_gkv,
                d.dr_accepts_pkv,

                l.loc_id,
                l.loc_label,
                l.loc_is_primary,
                l.loc_country,
                l.loc_plz,
                l.loc_city,
                l.loc_street,
                l.loc_housenumber,
                COALESCE(NULLIF(d.dr_phone, ''), l.loc_phone) AS loc_phone,
                COALESCE(NULLIF(d.dr_email, ''), l.loc_email) AS loc_email,
                COALESCE(NULLIF(d.dr_website, ''), l.loc_website) AS loc_website,
                l.loc_lat,
                l.loc_lng,
                l.loc_address_visibility,
                l.loc_geo_type,

                CASE
                    WHEN l.loc_lat IS NOT NULL
                     AND l.loc_lng IS NOT NULL
                     AND l.loc_lat <> ''
                     AND l.loc_lng <> ''
                    THEN 1
                    ELSE 0
                END AS has_coordinates,

                (
                    COALESCE(rv.pro, 0)
                    + COALESCE(wv.vote_improved, 0)
                ) AS pro,

                (
                    COALESCE(rv.neutral, 0)
                    + COALESCE(wv.vote_neutral, 0)
                ) AS neutral,

                (
                    COALESCE(rv.contra, 0)
                    + COALESCE(wv.vote_worsened, 0)
                ) AS contra,

                (
                    COALESCE(rv.pro, 0)
                    + COALESCE(wv.vote_improved, 0)
                    + COALESCE(rv.neutral, 0)
                    + COALESCE(wv.vote_neutral, 0)
                    + COALESCE(rv.contra, 0)
                    + COALESCE(wv.vote_worsened, 0)
                ) AS total_votes

            FROM {$doctorSource} d

            LEFT JOIN tbl_drs_locations_03 l
                ON d.dr_id = l.dr_id
               AND l.loc_id = (SELECT ll.loc_id FROM tbl_drs_locations_03 ll WHERE ll.dr_id = d.dr_id ORDER BY ll.loc_is_primary DESC, ll.loc_id LIMIT 1)

            LEFT JOIN v_lcn_empty_doctor_votes rv
                ON d.dr_id = rv.dr_id

            LEFT JOIN (
                SELECT dr_id,
                       SUM(CONVERT(vote USING utf8mb4) COLLATE utf8mb4_general_ci = 'pro') AS vote_improved,
                       SUM(CONVERT(vote USING utf8mb4) COLLATE utf8mb4_general_ci = 'neutral') AS vote_neutral,
                       SUM(CONVERT(vote USING utf8mb4) COLLATE utf8mb4_general_ci = 'contra') AS vote_worsened
                FROM v_lcn_doctor_votes
                WHERE dr_id = :votes_id
                  AND CONVERT(review_status USING utf8mb4) COLLATE utf8mb4_general_ci IN ('active', 'approved')
                GROUP BY dr_id
            ) wv ON d.dr_id = wv.dr_id

            WHERE d.dr_id = :id

            LIMIT 1
        ) AS results
    ";

    $doctorStmt = $pdo->prepare($doctorSql);
    $doctorStmt->bindValue(':id', $id, PDO::PARAM_INT);
    $doctorStmt->bindValue(':votes_id', $id, PDO::PARAM_INT);
    $doctorStmt->execute();

    $item = $doctorStmt->fetch();

    if (!$item) {
        sendJson([
            'ok' => false,
            'error' => true,
            'message' => 'Für diese Profil-ID wurde kein Datensatz gefunden.',
        ], 404);
    }

    $item['own_vote'] = null;
    $voterKey = lcnExistingVoterKey();

    if ($voterKey !== null) {
        $ownVoteStatement = $pdo->prepare("
            SELECT vote
            FROM v_lcn_doctor_votes
            WHERE voter_key = :voter_key AND dr_id = :dr_id
            LIMIT 1
        ");
        $ownVoteStatement->execute([':voter_key' => $voterKey, ':dr_id' => $id]);
        $ownVote = $ownVoteStatement->fetchColumn();
        $item['own_vote'] = $ownVote !== false ? $ownVote : null;
    }

    $termsSql = "
        SELECT
            t.term_id,
            t.term_type,
            t.term_code,
            t.term_label,
            t.term_desc,
            c.confidence
        FROM tbl_cpl_drs2terms_03 c
        INNER JOIN tbl_terms_03 t
            ON c.term_id = t.term_id
        WHERE c.dr_id = :id
        ORDER BY
            CASE t.term_type
                WHEN 'specialty' THEN 1
                WHEN 'badge' THEN 2
                WHEN 'accessibility' THEN 3
                ELSE 4
            END,
            t.term_label ASC
    ";

    $termsStmt = $pdo->prepare($termsSql);
    $termsStmt->bindValue(':id', $id, PDO::PARAM_INT);
    $termsStmt->execute();

    $terms = $termsStmt->fetchAll();
    $groupedTerms = groupTermsByType($terms);
    $research = lcnDoctorResearch($pdo, $id);
    $groupedTerms['specialty'] = $research['specialty'];

    $treatmentsSql = "
        SELECT c.treat_id,c.sort_order,t.slug,t.behandlung,t.typ,t.unterkategorie
        FROM v_lcn_provider_treatments c
        INNER JOIN v_lcn_treatments t ON c.treat_id=t.treat_id
        WHERE c.dr_id=:id
        ORDER BY CASE WHEN c.sort_order IS NULL OR c.sort_order=0 THEN 999999 ELSE c.sort_order END,t.typ,t.behandlung
    ";
    $treatmentsStmt = $pdo->prepare($treatmentsSql);
    $treatmentsStmt->bindValue(':id', $id, PDO::PARAM_INT);
    $treatmentsStmt->execute();

    $treatments = $treatmentsStmt->fetchAll();
    $treatmentIds = array_values(array_unique(array_column($treatments, 'treat_id')));
    if ($treatmentIds) {
        $placeholders = implode(',', array_fill(0, count($treatmentIds), '?'));
        // Count directly from the published relationships, deduplicating each provider per treatment.
        $providerStmt = $pdo->prepare("
            SELECT p.treat_nd_id, COUNT(DISTINCT d.dr_id) AS provider_count,
                   COUNT(DISTINCT p.lcn_id) AS provider_total
            FROM tbl_cpl_entities2treatments_nd p
            LEFT JOIN v_lcn_doctors d ON d.dr_id = p.lcn_id
            WHERE p.relation_status IN ('bestand', 'belegt')
              AND p.lcn_id IS NOT NULL AND p.treat_nd_id IN ($placeholders)
            GROUP BY p.treat_nd_id
        ");
        $providerStmt->execute($treatmentIds);
        $providerCounts = $providerStmt->fetchAll(PDO::FETCH_UNIQUE);
        foreach ($treatments as &$treatment) {
            $treatment += $providerCounts[$treatment['treat_id']] ?? ['provider_count' => 0, 'provider_total' => 0];
        }
        unset($treatment);
    }
    $treatments = lcnApplyDoctorTreatmentRatings($pdo, $treatments);

    $hasCoordinates = (int)$item['has_coordinates'] === 1;

    $item['dr_id'] = (int)$item['dr_id'];
    $item['social_profiles'] = lcnApprovedDoctorSocialProfiles($pdo, $item['dr_id']);
    $item['dr_is_dr'] = $item['dr_is_dr'] !== null ? (int)$item['dr_is_dr'] : null;

    $item['loc_id'] = $item['loc_id'] !== null ? (int)$item['loc_id'] : null;
    $item['loc_is_primary'] = $item['loc_is_primary'] !== null ? (int)$item['loc_is_primary'] : null;

    $item['has_coordinates'] = $hasCoordinates;

    if ($hasCoordinates) {
        $item['loc_lat'] = (float)$item['loc_lat'];
        $item['loc_lng'] = (float)$item['loc_lng'];
    } else {
        $item['loc_lat'] = null;
        $item['loc_lng'] = null;
    }

    $item['pro'] = (int)$item['pro'];
    $item['neutral'] = (int)$item['neutral'];
    $item['contra'] = (int)$item['contra'];
    $item['total_votes'] = (int)$item['total_votes'];

    $item['positive_ratio'] = (int)$item['positive_ratio'];
    $item['neutral_ratio'] = (int)$item['neutral_ratio'];
    $item['negative_ratio'] = (int)$item['negative_ratio'];

    foreach ($treatments as &$treatment) {
        $treatment['treat_id'] = (int)$treatment['treat_id'];
        $treatment['sort_order'] = $treatment['sort_order'] !== null ? (int)$treatment['sort_order'] : null;
        $treatment['pro'] = (int)$treatment['pro'];
        $treatment['neutral'] = (int)$treatment['neutral'];
        $treatment['contra'] = (int)$treatment['contra'];
        $treatment['total_votes'] = (int)$treatment['total_votes'];
        $treatment['positive_ratio'] = (float)$treatment['positive_ratio'];
        $treatment['neutral_ratio'] = (float)$treatment['neutral_ratio'];
        $treatment['negative_ratio'] = (float)$treatment['negative_ratio'];
        $treatment['provider_count'] = (int)$treatment['provider_count'];
    }
    unset($treatment);

    $groupedTreatments = groupTreatmentsByType($treatments);
    $analysis = buildTreatmentAnalysis($treatments);
    // All catalog profiles with more than five distinct, existing treatments.
    $counts = $pdo->query("
        SELECT COUNT(DISTINCT c.treat_nd_id) AS n
        FROM tbl_cpl_entities2treatments_nd c
        INNER JOIN v_lcn_doctors d ON d.dr_id = c.lcn_id
        INNER JOIN v_lcn_treatments t ON t.treat_id = c.treat_nd_id
        WHERE c.relation_status IN ('bestand', 'belegt')
        GROUP BY c.lcn_id
        HAVING COUNT(DISTINCT c.treat_nd_id) > 5
    ")->fetchAll(PDO::FETCH_COLUMN);
    $ownCount = count($treatmentIds);
    $eligible = count($counts);
    $atLeast = count(array_filter($counts, fn($count) => (int)$count >= $ownCount));
    $analysis['editorial'] = lcnEditorialMatches($treatments);
    $analysis['catalog'] = ['doctor_count'=>$eligible, 'minimum_exclusive'=>5, 'own_count'=>$ownCount, 'at_least_count'=>$ownCount>5?$atLeast:null, 'top_percent'=>$ownCount>5 && $eligible>0 ? (int)ceil(100*$atLeast/$eligible) : null];


    sendJson(['ok'=>true,'item'=>$item,'terms'=>$groupedTerms,'treatments'=>$treatments,'treatments_grouped'=>$groupedTreatments,'analysis'=>$analysis,'research'=>$research]);
} catch (InvalidArgumentException $e) {
    sendJson(['ok'=>false,'error'=>true,'message'=>'Ungültige Anfrage.'],400);
} catch (Throwable $e) {
    lcnLogApiError('doctor_detail',$e);
    sendJson(['ok'=>false,'error'=>true,'message'=>'Arztdetails konnten nicht geladen werden.'],500);
}
