<?php
// Read-only integration check. Run: php tests/hybrid_doctors_smoke.php
require_once __DIR__ . '/../api/_doctor_hybrid.php';
$base = $argv[1] ?? 'http://localhost/lcn/api/';
$pdo = lcnDoctorDatabase();
function check($condition, $message) {
    if (!$condition) throw new RuntimeException($message);
}
function request($path) {
    global $base;
    $body = file_get_contents($base . $path, false, stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 15]]));
    return [json_decode($body, true, 512, JSON_THROW_ON_ERROR), $http_response_header[0]];
}
[$list] = request('doctors_search.php?lat=51&lng=10&radiusKm=all&includeNoCoords=1');
$ids = array_column($list['items'], 'dr_id'); sort($ids);
$expected = array_map('intval', $pdo->query('SELECT dr_id FROM v_lcn_doctors ORDER BY dr_id')->fetchAll(PDO::FETCH_COLUMN));
check($list['ok'] && $ids === $expected, 'Expected all active providers once.');
foreach (array_intersect(LCN_PRIORITY_DOCTOR_IDS, $expected) as $id) {
    [$detail] = request('doctor_detail.php?id=' . $id);
    check($detail['ok'] && $detail['item']['dr_id'] === $id, "Detail failed: $id");
    $research = lcnDoctorResearch($pdo, $id);
    check($detail['research'] === $research, "Research changed or NULL lost: $id");
    $query = $pdo->prepare('SELECT c.treat_id FROM v_lcn_provider_treatments c JOIN v_lcn_treatments t USING (treat_id) WHERE c.dr_id = ?');
    $query->execute([$id]);
    $linked = array_map('intval', $query->fetchAll(PDO::FETCH_COLUMN)); sort($linked);
    $actual = array_column($detail['treatments'], 'treat_id'); sort($actual);
    check($linked === $actual, "Treatment links differ: $id");
}
foreach (array_diff([1,1165,999999], $expected) as $outside) {
    [$detail, $status] = request('doctor_detail.php?id=' . $outside);
    check(str_contains($status, '404') && !$detail['ok'], 'Outside selection must return 404.');
}
foreach ($list['specialties'] as $specialty) {
    [$filtered] = request('doctors_search.php?lat=51&lng=10&radiusKm=all&includeNoCoords=1&specialtyTermId=' . $specialty['term_id']);
    check($filtered['count'] === $specialty['doctor_count'], 'Specialty filter count mismatch.');
    foreach ($filtered['items'] as $item) check(in_array($specialty['term_label'], array_column($item['specialty_terms'], 'term_label'), true), 'Specialty filter mismatch.');
}
[$search] = request('doctors_search.php?lat=51&lng=10&radiusKm=all&includeNoCoords=1&search=Stingl');
check(in_array(627, array_column($search['items'], 'dr_id'), true), 'Name search failed.');
$profileUrl = $base . '../therapie_detail.php?treatment_id=789';
$profile = file_get_contents($profileUrl, false, stream_context_create(['http' => ['timeout' => 15]]));
check($profile !== false && str_contains($profile, 'data-treatment-id="789"')
    && str_contains($profile, 'NASA Lean Test'), 'Current treatment profile failed.');
echo "PASS: provider search, details, research, treatment links, specialty filters and the current treatment profile.\n";
