<?php
declare(strict_types=1);
require_once __DIR__ . '/../api/_lcn_db.php';

function ndEscape($value): string { return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function ndHas($value): bool { return is_bool($value) || ($value !== null && trim((string)$value) !== ''); }
function ndText($value): string { return ndEscape(is_bool($value) ? ($value ? 'Ja' : 'Nein') : $value); }
function ndFields(array $data, array $labels): string
{
    $html = '';
    foreach ($labels as $key => $label) {
        if (ndHas($data[$key] ?? null)) $html .= '<div><dt>' . ndEscape($label) . '</dt><dd>' . ndText($data[$key]) . (isset($data['field_sources']) && function_exists('ndFieldEvidence') ? ndFieldEvidence($data, $key) : '') . '</dd></div>';
    }
    return $html === '' ? '' : '<dl class="nd-facts">' . $html . '</dl>';
}
function ndCard(string $title, string $content, string $id = ''): string
{
    return $content === '' ? '' : '<section class="card"' . ($id ? ' id="' . ndEscape($id) . '"' : '') . '><h3>' . ndEscape($title) . '</h3>' . $content . '</section>';
}
function ndChips(array $values): string
{
    $values = array_values(array_filter($values, 'ndHas'));
    return $values ? '<div class="nd-chips">' . implode('', array_map(fn($v) => '<span>' . ndText($v) . '</span>', $values)) . '</div>' : '';
}
function ndSource($url, string $label = 'Quelle ansehen'): string
{
    if (!is_string($url) || !filter_var($url, FILTER_VALIDATE_URL) || !in_array(strtolower((string)parse_url($url, PHP_URL_SCHEME)), ['http', 'https'], true)) return '';
    return '<a href="' . ndEscape($url) . '" target="_blank" rel="noopener noreferrer">' . ndEscape($label) . ' ↗</a>';
}
function ndStart(string $title, bool $detail = false, bool $reduced = false): void
{
    ?><!DOCTYPE html>
<html lang="de"><head><link rel="stylesheet" href="styles/doctor_map_edges.css?v=map-result-cards-20261203"><script src="scripts/map_viewport.js?v=radius-fit-20261203"<?= $reduced ? ' defer' : '' ?>></script>
<script src="scripts/dummy_preferences.js?v=local-only-20261107" defer></script>
<script src="scripts/online_access.js?v=<?= $reduced ? 'therapie-detail-ladezeit' : 'provider-overview-label-20261108' ?>" defer<?= $reduced ? ' data-lazy-online' : '' ?>></script><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title><?= ndEscape($title) ?> · Long Covid Navigator</title>
<link rel="stylesheet" href="styles/general.css?v=table-cell-wrap-20261115"><link rel="stylesheet" href="styles/navigation.css?v=local-controls-row-20261108"><link rel="stylesheet" href="styles/footer-style.css?v=b4b1163611">
<link rel="stylesheet" href="styles/arzt_detail_konzept.css?v=local-role-preview-20261108"><link rel="stylesheet" href="styles/top_recommendation_map.css"><link rel="stylesheet" href="styles/treatments_nd.css?v=tablet-tables-20261107">
<link rel="stylesheet" href="styles/treatments_nd_provider_beta.css?v=<?= filemtime(__DIR__ . '/../styles/treatments_nd_provider_beta.css') ?>">
<script src="scripts/access-nav.js?v=copy-fragment-20261116" defer></script><script src="scripts/image-registry.js?v=5" defer></script><script src="scripts/treatments_nd.js?v=<?= filemtime(__DIR__ . '/../scripts/treatments_nd.js') ?>" defer></script>
<?php if ($reduced): ?>
<link rel="stylesheet" href="styles/experience_guide.css?v=<?= filemtime(__DIR__ . '/../styles/experience_guide.css') ?>">
<script src="scripts/detail_tab_navigation.js?v=<?= filemtime(__DIR__ . '/../scripts/detail_tab_navigation.js') ?>" defer></script>
<link rel="stylesheet" href="styles/detail_guide_topics.css?v=<?= filemtime(__DIR__ . '/../styles/detail_guide_topics.css') ?>">
<script src="scripts/detail_guide_topics.js?v=<?= filemtime(__DIR__ . '/../scripts/detail_guide_topics.js') ?>" defer></script>
<script src="scripts/therapy_alternatives_reading.js?v=<?= filemtime(__DIR__ . '/../scripts/therapy_alternatives_reading.js') ?>" defer></script>
<script src="scripts/therapy_alternatives_contribution.js?v=<?= filemtime(__DIR__ . '/../scripts/therapy_alternatives_contribution.js') ?>" defer></script>
<script src="scripts/experience_guide.js?v=<?= filemtime(__DIR__ . "/../scripts/experience_guide.js") ?>" defer></script>
<link rel="stylesheet" href="styles/treatments_nd_reduced.css?v=mobile-zugang-20261202"><link rel="stylesheet" href="styles/treatments_nd_chrome.css?v=tablet-kostenskala-20261202"><script src="scripts/cost_preferences.js?v=kompakte-rundung-20261201" defer data-lazy-rates></script><script src="scripts/treatment_dashboard_score.js?v=genesungsfortschritt-20261120" defer></script><script src="scripts/symptom_search.js?v=1" defer></script><script src="scripts/treatments_nd_reduced.js?v=community-anzahl-20261203" defer></script>
<?php else: ?><script src="scripts/treatments_nd_inputs.js?v=2" defer></script><script src="scripts/treatments_nd_demo.js?v=local-only-20261107" defer></script><script src="scripts/treatments_nd_dashboard.js?v=3" defer></script><?php endif; ?>
<script src="scripts/treatments_nd_map.js?v=<?= filemtime(__DIR__ . '/../scripts/treatments_nd_map.js') ?>" defer></script>
<link rel="stylesheet" href="styles/maps_shared.css?v=location-dark-blue-20261105"><link rel="stylesheet" href="styles/detail_layout_shared.css?v=<?= filemtime(__DIR__ . '/../styles/detail_layout_shared.css') ?>"><link rel="stylesheet" href="styles/catalog_relations.css?v=<?= filemtime(__DIR__ . "/../styles/catalog_relations.css") ?>"><script src="scripts/catalog_relations.js?v=<?= filemtime(__DIR__ . "/../scripts/catalog_relations.js") ?>" defer></script><script src="scripts/treatment_relationships.js?v=<?= filemtime(__DIR__ . "/../scripts/treatment_relationships.js") ?>" defer></script><script src="scripts/treatment_combinations.js?v=<?= filemtime(__DIR__ . "/../scripts/treatment_combinations.js") ?>" defer></script><script src="scripts/treatment_classification.js?v=<?= filemtime(__DIR__ . "/../scripts/treatment_classification.js") ?>" defer></script><script src="scripts/treatment_taxonomy.js?v=<?= filemtime(__DIR__ . "/../scripts/treatment_taxonomy.js") ?>" defer></script><script src="scripts/alternative_tile_alignment.js?v=3" defer></script><link rel="stylesheet" href="styles/detail_responsive.css?v=<?= filemtime(__DIR__ . '/../styles/detail_responsive.css') ?>"><script src="scripts/detail_responsive.js?v=<?= filemtime(__DIR__ . '/../scripts/detail_responsive.js') ?>" defer></script><link rel="stylesheet" href="styles/therapy_dashboard.css?v=tablet-tables-20261107"><link rel="stylesheet" href="styles/dashboard_shared.css?v=1"><script src="scripts/feedback_context.js?v=responsive-20261107" defer data-lcn-feedback-loader></script><link rel="stylesheet" href="styles/therapy_scroll.css?v=2"><script src="scripts/therapy_scroll.js?v=2" defer></script><script src="scripts/scroll_restore.js" defer></script></head><body class="nd-page<?= $detail ? ' nd-detail compact-doctor-header' : '' ?><?= $reduced ? ' ux-page' : '' ?>"><div id="header-placeholder"><?php if ($reduced): ?>
<header class="profile"><div class="detail-brand-group"><a class="detail-brand" href="index.html" aria-label="LCN – zur Startseite"><img data-lcn-image="brand-logo" alt=""><span>LCN</span></a><a class="detail-back-link" href="therapien_suche.html"><span aria-hidden="true">←</span><span class="detail-back-label">Therapie-Suche</span></a></div><div class="profile-copy"><h1><?= ndEscape($title) ?></h1><p>Therapie</p></div><?php if (lcnDummyDataAllowed()): ?><div class="nd-local-controls"><button type="button" id="nd-demo-header-toggle" aria-pressed="false">Dummy-Daten sind aus</button></div><?php endif; ?><button class="detail-menu-toggle" type="button" aria-label="Hauptnavigation öffnen" aria-expanded="false" aria-controls="nd-main-menu"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></header>
<nav id="nd-main-menu" class="detail-main-menu" aria-label="Hauptnavigation" hidden><ul><li><a href="index.html">Startseite</a></li><li><a href="behandler_suche.html">Behandler:innen suchen</a></li><li><a href="therapien_suche.html">Therapien suchen</a></li><li><a href="mitgestalten.html">Mitgestalten</a></li></ul></nav>
<?php elseif ($detail): ?>
<header class="profile"><div class="detail-brand-group"><a class="detail-brand" href="index.html"><img data-lcn-image="brand-logo" alt=""><span>LCN</span></a><a class="detail-back-link" href="therapien_suche.html">← <span class="detail-back-label">Therapie-Suche</span></a></div><div class="profile-copy"><h1><?= ndEscape($title) ?></h1><p>Therapie<?php if (lcnDummyDataAllowed()): ?> · <button type="button" id="nd-demo-header-toggle" aria-pressed="false">Dummydaten laden …</button><?php endif; ?></p></div><button class="detail-menu-toggle" type="button" aria-label="Hauptnavigation öffnen" aria-expanded="false" aria-controls="nd-main-menu"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></header>
<div id="nd-main-menu" hidden><?php readfile(__DIR__ . '/header.html'); ?></div>
<?php else: readfile(__DIR__ . '/header.html'); endif; ?></div>
<main class="page-shell nd-shell"><nav class="nd-breadcrumb" aria-label="Brotkrumennavigation"><a href="index.html">Startseite</a><span aria-hidden="true">/</span><a href="therapien_suche.html">Therapien</a></nav>
<?php if (!$detail): ?><div class="nd-test-note"><strong>Therapieübersicht</strong><span>Redaktionelle Daten</span></div><?php endif; ?>
<?php
}
function ndEnd(): void
{
    ?></main><div id="footer-placeholder"><?php readfile(__DIR__ . '/footer.html'); ?></div></body></html><?php
}




