<?php
require_once __DIR__ . '/_lcn_db.php';

header('Content-Type: application/json; charset=utf-8');

function fetchJsonWithCurl($url) {
    $ch = curl_init($url);

    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_HTTPHEADER => [
            'Accept: application/json'
        ],
    ]);

    $body = curl_exec($ch);
    $curlError = curl_error($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

    curl_close($ch);

    if ($body === false || $curlError) {
        throw new Exception("Geoapify-Anfrage fehlgeschlagen: " . $curlError);
    }

    if ($httpCode < 200 || $httpCode >= 300) {
        throw new Exception("Geoapify antwortete mit HTTP-Code " . $httpCode);
    }

    $data = json_decode($body, true);

    if (!is_array($data)) {
        throw new Exception("Geoapify-Antwort konnte nicht als JSON gelesen werden.");
    }

    return $data;
}

try {
    $query = trim($_GET['q'] ?? '');

    if ($query === '') {
        throw new InvalidArgumentException("Parameter fehlt: q");
    }

    if (mb_strlen($query) < 2) {
        throw new InvalidArgumentException("Der Suchbegriff ist zu kurz.");
    }

    if (mb_strlen($query) > 200) {
        throw new InvalidArgumentException("Der Suchbegriff ist zu lang.");
    }

    $apiKey = lcnEnv('GEOAPIFY_API_KEY', '');

    if ($apiKey === '' || $apiKey === 'DEIN_GEOAPIFY_KEY_HIER') {
        throw new Exception("GEOAPIFY_API_KEY fehlt in der .env-Datei.");
    }

    $countries = ['deutschland' => 'de', 'österreich' => 'at', 'schweiz' => 'ch'];
    $countryParameter = $_GET['country'] ?? '';
    $country = is_string($countryParameter) ? strtolower($countryParameter) : '';
    if (!in_array($country, $countries, true)) {
        $country = implode(',', $countries);
        if (preg_match('/[\s,](Deutschland|Österreich|Schweiz)$/iu', $query, $matches)) {
            $country = $countries[mb_strtolower($matches[1])];
        }
    }
    $suggestions = ($_GET['suggest'] ?? '') === '1';
    $type = '';
    if ($suggestions) {
        if (preg_match('/^\d{2,5}$/', $query)) $type = 'postcode';
        elseif (!preg_match('/[\d,]|(?:straße|strasse|str\.|weg|platz|allee|gasse|ring|ufer|damm)\b|^(?:am|im|auf|an der|an den|unter den)\s/iu', $query)) $type = 'city';
    }
    if (($_GET['city_only'] ?? '') === '1') $type = 'city';
    $url =
        'https://api.geoapify.com/v1/geocode/' . ($suggestions ? 'autocomplete' : 'search') .
        '?text=' . urlencode($query) .
        ($type !== '' ? '&type=' . $type : '') .
        '&format=json' .
        '&limit=5' .
        '&filter=countrycode:' . $country .
        '&bias=countrycode:none' .
        '&lang=de' .
        '&apiKey=' . urlencode($apiKey);

    $data = fetchJsonWithCurl($url);
    $results = $data['results'] ?? [];
    if ($suggestions && $type === 'city' && !$results) {
        $type = '';
        $data = fetchJsonWithCurl(str_replace('&type=city', '', $url));
        $results = $data['results'] ?? [];
    }
    if ($suggestions && $type === '') {
        $results = array_values(array_filter($results, static fn($row) => in_array($row['result_type'] ?? '', ['city','postcode','street','building','suburb'], true)));
        usort($results, static fn($a,$b) => (($a['result_type'] ?? '') === 'city' ? 0 : 1) <=> (($b['result_type'] ?? '') === 'city' ? 0 : 1));
    }

    if (count($results) === 0) {
        http_response_code(404);

        echo json_encode([
            'ok' => false,
            'error' => true,
            'message' => 'Kein Standort gefunden.',
            'query' => $query,
        ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

        exit;
    }

    $first = $results[0];

    $lat = $first['lat'] ?? null;
    $lng = $first['lon'] ?? null;

    if ($lat === null || $lng === null) {
        throw new Exception("Geoapify-Ergebnis enthält keine Koordinaten.");
    }

    $normalizedResults = array_map(static function ($result) use ($query) {
        return [
            'lat' => (float)($result['lat'] ?? 0),
            'lng' => (float)($result['lon'] ?? 0),
            'formatted' => $result['formatted'] ?? $query,
            'postcode' => $result['postcode'] ?? null,
            'city' => $result['city'] ?? ($result['county'] ?? null),
            'country' => $result['country'] ?? null,
        ];
    }, $results);

    echo json_encode([
        'ok' => true,
        'query' => $query,
        'source' => 'geoapify',
        'result' => [
            'lat' => (float)$lat,
            'lng' => (float)$lng,
            'formatted' => $first['formatted'] ?? $query,
            'postcode' => $first['postcode'] ?? null,
            'city' => $first['city'] ?? ($first['county'] ?? null),
            'country' => $first['country'] ?? null,
        ],
        'results' => $normalizedResults,
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

} catch (InvalidArgumentException $e) {
    http_response_code(400);

    echo json_encode([
        'ok' => false,
        'error' => true,
        'message' => 'Ungueltige Ortsanfrage.',
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

} catch (Throwable $e) {
    lcnLogApiError('geocode_location', $e);
    http_response_code(500);

    echo json_encode([
        'ok' => false,
        'error' => true,
        'message' => 'Ortssuche konnte nicht ausgefuehrt werden.',
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
}
