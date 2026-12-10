<?php
// Read-only regression check for the October 2026 ID migration.
require_once __DIR__.'/../api/_treatments_nd.php';
require_once __DIR__.'/../api/_treatment_id_migration.php';
$p=lcnTreatmentsNdDatabase();
foreach(LCN_PREVIOUS_ND_IDS as $previous=>$current){
    $item=lcnNdDetail($p,$current);
    if(!$item || ($item['legacy_treat_id']!==null && (int)$item['legacy_treat_id']!==$current))throw new RuntimeException('ID mismatch '.$current);
    $html=file_get_contents('http://localhost/lcn/therapie_detail.php?treatment_id='.$current);
    if(!str_contains($html,'data-treatment-id="'.$current.'"'))throw new RuntimeException('Current profile mismatch '.$current);
}
if (lcnDatabaseProfile() === 'LOCAL_LTN') {
    $context = stream_context_create(['http' => ['follow_location' => 0, 'timeout' => 15]]);
    foreach (['nd_id=1', 'treat_id=409'] as $query) {
        file_get_contents('http://localhost/lcn/therapie_detail.php?' . $query, false, $context);
        $headers = array_map('strtolower', $http_response_header ?? []);
        if (!str_contains($headers[0] ?? '', '302') || !in_array('location: therapien_suche.html', $headers, true)) {
            throw new RuntimeException('Unexpected local legacy route: ' . $query);
        }
    }
}
$refs=$p->query("SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME='tbl_treatments_nd'")->fetchAll();
foreach($refs as $r){$t=$r['TABLE_NAME'];$c=$r['COLUMN_NAME'];$n=$p->query("SELECT COUNT(*) FROM `$t` c LEFT JOIN tbl_treatments_nd t ON t.treat_nd_id=c.`$c` WHERE c.`$c` IS NOT NULL AND t.treat_nd_id IS NULL")->fetchColumn();if($n)throw new RuntimeException('Orphans '.$t);}
echo "29 current therapy profiles verified; all treatment foreign keys resolve.\n";
