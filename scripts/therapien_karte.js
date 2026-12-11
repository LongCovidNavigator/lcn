// =========================
// Therapien-Seite - Version 8
// Ergänzt:
// - Radius frei eingeben
// - Radius-Kreis auf Karte anzeigen
// - Distanz in Tabellen-Behandler:innen-Zelle anzeigen
// - Intelligente Suche nach Name, Alias und Oberbegriff
// =========================

let currentTreatments = [];
let currentCategories = [];
let currentSubcategoriesByCategory = {};
const treatmentMobileResults = window.matchMedia("(max-width: 760px)");
const treatmentOnlineGroupLabels = ["Therapien mit Online-Angebot (ortsunabhängig)", "Weitere Therapien"];
let currentViewMode = getSavedTreatmentResultsView();
const treatmentCardBatchSize = 30;
let visibleTreatmentCardCount = treatmentCardBatchSize;
const treatmentTableBatchSize = 50;
let visibleTreatmentTableCount = treatmentTableBatchSize;
let selectedTreatmentsForCompare = [];
let showOnlyTreatmentCompareSelection = false;
const treatmentCompareMaxItems = 5;

let treatmentMap = null;
let pendingTreatmentMapRender = null;
let treatmentMarkerGroup = null;
let treatmentUserLocationMarker = null;
let treatmentRadiusCircle = null;
let treatmentUserLocationIcon = null;
let currentTreatmentUserLocation = null;
let currentTreatmentCompareMapData = null;
let currentTreatmentCompareMapKey = "";
let treatmentSmartSearchOverride = null;
let treatmentAliasSmartSuggestController = null;
let treatmentAliasSmartSuggestions = [];
let currentTreatmentLocationMode = "radius";
let currentTreatmentTableSortKey = null;
let currentTreatmentTableSortDirection = "asc";
let treatmentAutoApplyTimer = null;
let treatmentSearchRequestId = 0;
let treatmentSearchController = null;
let loadedTreatmentSearchKey = null;
let treatmentResultsMessage = "Therapien werden geladen …";
let currentTreatmentMapData = null;
let treatmentLocationSuggestionTimer = null;
let treatmentLocationSuggestionController = null;
let treatmentLocationSuggestions = [];
let treatmentTableResizeTimer = null;

const treatmentLocationStorageKey = "lcn_treatment_location_preference";
const sharedLocationStorageKey = "lcn_shared_location_preference";
const sharedLocationClearedStorageKey = "lcn_shared_location_cleared";
const treatmentNameCollator = new Intl.Collator("de", { sensitivity: "base" });

const treatmentDefaultMapCenter = {
    lat: 51.1657,
    lng: 10.4515,
    label: "Deutschland"
};

const treatmentMapMarkerColors = [
    "#0072B2",
    "#D55E00",
    "#009E73",
    "#CC79A7",
    "#F0E442"
];

document.addEventListener("DOMContentLoaded", function () {
    const radiusModeButton = document.getElementById("treatment-location-mode-radius-button");
    const cityModeButton = document.getElementById("treatment-location-mode-city-button");

    if (radiusModeButton) {
        radiusModeButton.addEventListener("click", function () {
            setTreatmentLocationMode("radius");
            applyTreatmentFiltersFromControls();
        });
    }

    if (cityModeButton) {
        cityModeButton.addEventListener("click", function () {
            setTreatmentLocationMode("city");
            applyTreatmentFiltersFromControls();
        });
    }

    initTreatmentPage();
});

async function initTreatmentPage() {
    bindTreatmentNavigationEvents();
    bindTreatmentSmartSearchEvents();
   
    bindTreatmentViewSwitchEvents();
    setTreatmentViewMode(currentViewMode);
    treatmentMobileResults.addEventListener("change", () => setTreatmentViewMode(getSavedTreatmentResultsView()));
    bindTreatmentCompareControls();
    bindTreatmentCardContainerEvents();
    bindTreatmentTableContainerEvents();
    bindTreatmentMapEvents();
    document.getElementById("treatment-community-status-select")?.addEventListener("change",loadTreatmentResults);
    window.addEventListener("resize", function () {
        clearTimeout(treatmentTableResizeTimer);
        treatmentTableResizeTimer = setTimeout(function () {
            if (currentViewMode === "table") {
                renderTreatmentResultsTable(getDisplayedTreatments());
            }
        }, 100);
    });
    setTreatmentLocationMode("radius");
    await restoreTreatmentLocationPreference();
    updateTreatmentRadiusInputState();
    await loadTreatmentResults();
}

async function loadTreatmentResults() {
    clearTimeout(treatmentAutoApplyTimer);
    treatmentAutoApplyTimer = null;

    if (treatmentSearchController) {
        treatmentSearchController.abort();
    }
    treatmentSearchController = new AbortController();
    const { signal } = treatmentSearchController;
    const requestId = ++treatmentSearchRequestId;
    setTreatmentSearchProgress(true);
    const statusFilter = document.getElementById("treatment-community-status-select")?.value || "all";
    loadedTreatmentSearchKey = null;
    const activeFilters = getTreatmentFilters();
    const hasSmartSearchOverride = Boolean(treatmentSmartSearchOverride);
    const catalogUrl = buildTreatmentSearchUrl(true);
    const searchKey = getTreatmentSearchKey(catalogUrl, statusFilter);
    const catalogRequest = fetch(catalogUrl, { signal });
    const communityRequest = statusFilter === "approved" ? null : loadTreatmentCommunityResults(signal);

    try {
        const response = await catalogRequest;
        if (!response.ok) {
            throw new Error("Fehler beim Laden der Therapiedaten.");
        }

        const data = await response.json();
        if (requestId !== treatmentSearchRequestId) return;
        if (!data.ok || !Array.isArray(data.items)) {
            throw new Error("Unerwartetes API-Format.");
        }

        const catalogItems = statusFilter === "unreviewed" ? [] : data.items;
        visibleTreatmentCardCount = treatmentCardBatchSize;
        visibleTreatmentTableCount = treatmentTableBatchSize;
        currentCategories = Array.isArray(data.categories) ? data.categories : [];
        currentSubcategoriesByCategory = data.subcategories_by_category || {};
        currentTreatmentMapData = data.map && typeof data.map === "object" ? data.map : null;
        populateTreatmentCategorySelect(currentCategories);
        populateTreatmentSubcategorySelect();

        if (!communityRequest || catalogItems.length) {
            showTreatmentResults(catalogItems);
        }
        if (!communityRequest) {
            loadedTreatmentSearchKey = searchKey;
            return;
        }

        const communityItems = await communityRequest;
        if (requestId !== treatmentSearchRequestId) return;
        const matchingCommunityItems = communityItems.filter(function (item) {
            if (hasSmartSearchOverride) return false;
            if (activeFilters.category && String(item.typ || "") !== activeFilters.category) return false;
            if (activeFilters.subcategory && String(item.unterkategorie || "") !== activeFilters.subcategory) return false;
            if (Number(item.positive_ratio || 0) < activeFilters.minPositiveRatio || Number(item.healing_ratio || 0) < activeFilters.minHealingRatio || Number(item.negative_ratio || 0) > activeFilters.maxNegativeRatio) return false;
            return activeFilters.minProviderCount === 0 && !activeFilters.onlyWithProvider;
        });
        if (!catalogItems.length || matchingCommunityItems.length) {
            showTreatmentResults(catalogItems.concat(matchingCommunityItems));
        }
        loadedTreatmentSearchKey = searchKey;
    } catch (error) {
        if (error.name === "AbortError" || requestId !== treatmentSearchRequestId) return;

        console.error("Fehler beim Laden der Therapien:", error);
        currentTreatments = [];
        currentTreatmentMapData = null;
        treatmentResultsMessage = "Fehler beim Laden der Therapiedaten.";
        renderTreatmentResultsWithFocus(renderCurrentTreatmentView);
        updateTreatmentResultsCount(0, 0);
        renderTreatmentMap([], currentTreatmentMapData, "Die Kartendaten konnten nicht geladen werden.");
    } finally {
        if (requestId === treatmentSearchRequestId) setTreatmentSearchProgress(false);
    }
}

function setTreatmentSearchProgress(updating) {
    const status = document.getElementById("treatment-search-progress");
    const message = updating ? "Treffer werden aktualisiert …" : "";
    if (status && status.textContent !== message) status.textContent = message;
}

async function loadTreatmentCommunityResults(signal) {
    const search = document.getElementById("treatment-alias-smart-input")?.value.trim() || "";
    try {
        const response = await fetch(`api/community_public.php?entity_type=treatment&search=${encodeURIComponent(search)}`, { signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        return Array.isArray(data.items) ? data.items : [];
    } catch (error) {
        if (error.name !== "AbortError") {
            console.warn("Community-Vorschläge konnten nicht geladen werden:", error);
        }
        return [];
    }
}

function showTreatmentResults(items) {
    currentTreatments = items.map(normalizeTreatment);
    treatmentResultsMessage = "Keine Therapien gefunden.";
    syncSelectedTreatmentsWithCurrentResults();
    applyClientSideTreatmentSort();
    updateTreatmentResultsCount(currentTreatments.length, currentTreatments.length);
    renderTreatmentResultsWithFocus(refreshTreatmentDisplay);
}

function renderTreatmentResultsWithFocus(render) {
    const focused = document.activeElement;
    const results = focused?.closest("#treatment-card-results, #treatment-results-body");
    const entry = focused?.closest("tr[data-treat-id], article[data-treat-id]");
    const href = focused?.getAttribute("href");
    const compareButton = focused?.matches(".treatment-compare-add-button");

    render();

    if (!results || focused.isConnected) return;

    const replacementEntry = entry
        ? results.querySelector(`tr[data-treat-id="${entry.dataset.treatId}"], article[data-treat-id="${entry.dataset.treatId}"]`)
        : null;
    const replacement = href
        ? Array.from(replacementEntry?.querySelectorAll("a[href]") || []).find(link => link.getAttribute("href") === href)
        : compareButton && replacementEntry?.querySelector(".treatment-compare-add-button");
    (replacement || document.getElementById("treatment-alias-smart-input"))?.focus({ preventScroll: true });
}

function buildTreatmentSearchUrl(includeMap = false) {
    const filters = getTreatmentFilters();
    const params = new URLSearchParams();

    if (treatmentSmartSearchOverride && Array.isArray(treatmentSmartSearchOverride.treatIds)) {
        const treatIds = treatmentSmartSearchOverride.treatIds
            .map(function (id) {
                return Number(id);
            })
            .filter(function (id) {
                return Number.isFinite(id) && id > 0;
            });

        params.set("treat_ids", treatIds.length > 0 ? treatIds.join(",") : "0");
    } else {
        const activeSearchTerm = filters.searchTerm;

        if (activeSearchTerm !== "") {
            params.set("search", activeSearchTerm);
        }
    }

    if (filters.category !== "") {
        params.set("category", filters.category);
    }

    if (filters.subcategory) params.set("subcategory", filters.subcategory);
    params.set("categories", JSON.stringify(filterValues("treatment-category-select")));
    params.set("subcategories", JSON.stringify(filterValues("treatment-subcategory-select")));

    const currentCity = getCurrentTreatmentCity();

    if (filters.onlyCurrentCity && currentCity !== "") {
        params.set("provider_city", currentCity);
    }

    if (filters.radiusKm > 0 && currentTreatmentUserLocation) {
        params.set("provider_lat", String(currentTreatmentUserLocation.lat));
        params.set("provider_lng", String(currentTreatmentUserLocation.lng));
        params.set("radius_km", String(filters.radiusKm));
    }

    params.set("include_dummy", window.LCNDummy?.get() ? "1" : "0");
    params.set("min_positive", String(filters.minPositiveRatio));
    params.set("min_healing", String(filters.minHealingRatio));
    params.set("max_negative", String(filters.maxNegativeRatio));
    params.set("min_provider", String(filters.minProviderCount));
    params.set("only_with_provider", filters.onlyWithProvider ? "1" : "0");
    params.set("include_no_coords", filters.includeNoCoords ? "1" : "0");
    params.set("mapped_providers_only", filters.mappedProvidersOnly ? "1" : "0");

    if (filters.sortKey === "distance") {
        params.set("sort", "name");
        params.set("direction", "asc");
    } else if (filters.sortKey === "matching_provider_count" && !hasActiveTreatmentSearchArea()) {
        params.set("sort", "provider_count");
        params.set("direction", filters.sortDirection);
    } else {
        params.set("sort", filters.sortKey);
        params.set("direction", filters.sortDirection);
    }

    if (includeMap) {
        const origin = currentTreatmentUserLocation || treatmentDefaultMapCenter;
        if (!currentTreatmentUserLocation) params.set("map_all", "1");
        params.set("include_map", "1");
        params.set("lat", String(origin.lat));
        params.set("lng", String(origin.lng));
    }

    return `api/treatments_search.php?${params.toString()}`;
}

function getTreatmentSearchKey(url, statusFilter) {
    const params = new URLSearchParams(url.slice(url.indexOf("?") + 1));
    params.delete("sort");
    params.delete("direction");
    return JSON.stringify([statusFilter, params.toString()]);
}


function treatmentDetailUrl(treatment) {
    return treatment.nd_id ? 'therapie_detail.php?treatment_id='+encodeURIComponent(treatment.nd_id) : 'therapie_detail.php?treatment_id='+encodeURIComponent(treatment.treat_id)+'&source=priority';
}
function normalizeTreatment(treatment) {
    return {
        nd_id: Number(treatment.nd_id || 0),
        review_pending: Boolean(treatment.review_pending),
        treat_id: Number(treatment.treat_id ?? 0),
        slug: treatment.slug || "",
        behandlung: treatment.behandlung || "",
        typ: treatment.typ || "",
        unterkategorie: treatment.unterkategorie || "",
        pro: Number(treatment.pro ?? 0),
        neutral: Number(treatment.neutral ?? 0),
        contra: Number(treatment.contra ?? 0),
        total_votes: Number(treatment.total_votes ?? 0),
        positive_ratio: Number(treatment.positive_ratio ?? 0),
        healing_ratio: Number(treatment.healing_ratio ?? 0),
        neutral_ratio: Number(treatment.neutral_ratio ?? 0),
        negative_ratio: Number(treatment.negative_ratio ?? 0),
        own_vote: ['pro', 'neutral', 'contra'].includes(treatment.own_vote) ? treatment.own_vote : null,
        is_community_preview: Boolean(treatment.is_community_preview),
        community_submission_id: Number(treatment.community_submission_id||0),
        community_status: treatment.community_status||null,
        provider_count: Number(treatment.provider_count ?? 0),
        total_provider_count: Number(treatment.total_provider_count ?? treatment.provider_count ?? 0),
        matching_provider_count: Number(treatment.matching_provider_count ?? 0),
        unlocated_provider_count: Number(treatment.unlocated_provider_count ?? 0),
        nearest_provider: normalizeNearestProvider(treatment.nearest_provider),
        online_at_home: treatment.online_at_home === true,
        nearest_provider_distance_km: treatment.nearest_provider_distance_km === null || treatment.nearest_provider_distance_km === undefined
            ? null
            : Number(treatment.nearest_provider_distance_km)
    };
}

function normalizeNearestProvider(provider) {
    if (!provider || !hasValidCoordinates(provider.loc_lat, provider.loc_lng)) {
        return null;
    }

    return {
        treat_id: Number(provider.treat_id ?? 0),
        dr_id: Number(provider.dr_id ?? 0),
        dr_display_name: provider.dr_display_name || "",
        loc_label: provider.loc_label || "",
        loc_country: provider.loc_country || "",
        loc_plz: provider.loc_plz || "",
        loc_city: provider.loc_city || "",
        loc_street: provider.loc_street || "",
        loc_housenumber: provider.loc_housenumber || "",
        loc_phone: provider.loc_phone || "",
        loc_email: provider.loc_email || "",
        loc_website: provider.loc_website || "",
        loc_lat: Number(provider.loc_lat),
        loc_lng: Number(provider.loc_lng),
        distance_km: provider.distance_km === null || provider.distance_km === undefined
            ? null
            : Number(provider.distance_km)
    };
}

function bindTreatmentNavigationEvents() {
    const navigationToggleButton = document.getElementById("treatment-navigation-toggle-button");
    const navigationContent = document.getElementById("treatment-navigation-content");

    if (navigationToggleButton && navigationContent) {
        navigationToggleButton.addEventListener("click", function () {
            const isCollapsed = navigationContent.classList.toggle("is-collapsed");
            navigationToggleButton.classList.toggle("is-collapsed", isCollapsed);
            navigationToggleButton.setAttribute("aria-expanded", String(!isCollapsed));
        });
    }

    const resetButton = document.getElementById("treatment-filter-reset-button");
    const sortSelects = [
        document.getElementById("treatment-sort-select"),
        document.getElementById("treatment-results-sort-select")
    ].filter(Boolean);
    const categorySelect = document.getElementById("treatment-category-select");
    const onlyWithProviderInput = document.getElementById("treatment-only-with-provider-input");
    const mappedProvidersOnlyInput = document.getElementById("treatment-mapped-providers-only-input");
    const radiusEnabledInput = document.getElementById("treatment-radius-enabled-input");
    const includeNoCoordsInput = document.getElementById("treatment-include-no-coords-input");
    const radiusInput = document.getElementById("treatment-radius-input");
    const minProviderInput = document.getElementById("treatment-min-provider-input");
    const locationInput = document.getElementById("treatment-location-input");
    const locationClearButton = document.getElementById("treatment-location-clear-button");

    if (resetButton) {
        resetButton.addEventListener("click", resetTreatmentFilters);
    }

    updateTreatmentSortSelects();

    sortSelects.forEach(function (sortSelect) {
        sortSelect.addEventListener("change", function () {
            sortSelects.forEach(function (otherSelect) {
                otherSelect.value = sortSelect.value;
            });
            currentTreatmentTableSortKey = null;
            currentTreatmentTableSortDirection = "asc";
            const statusFilter = document.getElementById("treatment-community-status-select")?.value || "all";
            if (loadedTreatmentSearchKey !== getTreatmentSearchKey(buildTreatmentSearchUrl(true), statusFilter)) {
                applyTreatmentFiltersFromControls();
                return;
            }

            visibleTreatmentCardCount = treatmentCardBatchSize;
            visibleTreatmentTableCount = treatmentTableBatchSize;
            applyClientSideTreatmentSort();
            refreshTreatmentDisplay();
        });
    });

    if (categorySelect) {
        categorySelect.addEventListener("change", function () {
            setInputValue("treatment-subcategory-select", "");
            document.getElementById("treatment-subcategory-select")._filterValues=[];
            populateTreatmentSubcategorySelect();
            applyTreatmentFiltersFromControls();
        });
    }

    document.getElementById("treatment-subcategory-select")?.addEventListener("change", applyTreatmentFiltersFromControls);

    if (radiusInput) {
        radiusInput.addEventListener("blur", function () {
            normalizeRadiusInput();
        });

        radiusInput.addEventListener("keydown", function (event) {
            if (event.key === "Enter") {
                event.preventDefault();
                normalizeRadiusInput();
                applyTreatmentFiltersFromControls();
            }
        });
    }

    if (onlyWithProviderInput) {
        onlyWithProviderInput.addEventListener("change", function () {
            if (minProviderInput) {
                minProviderInput.value = onlyWithProviderInput.checked
                    ? Math.max(1, Number(minProviderInput.value || 0))
                    : 0;
            }

            applyTreatmentFiltersFromControls();
        });
    }

    if (mappedProvidersOnlyInput) {
        mappedProvidersOnlyInput.addEventListener("change", function () {
            updateTreatmentRadiusInputState();
            applyTreatmentFiltersFromControls();
        });
    }

    if (radiusEnabledInput) {
        radiusEnabledInput.addEventListener("change", function () {
            updateTreatmentRadiusInputState();
            applyTreatmentFiltersFromControls();
        });
    }

    if (includeNoCoordsInput) {
        includeNoCoordsInput.addEventListener("change", applyTreatmentFiltersFromControls);
    }

    if (minProviderInput) {
        minProviderInput.addEventListener("keydown", function (event) {
            if (event.key === "Enter") {
                event.preventDefault();
                applyTreatmentFiltersFromControls();
            }
        });
    }

    if (locationClearButton) {
        locationClearButton.addEventListener("click", function () {
            resetTreatmentLocation();
        });
    }

    if (locationInput) {
        locationInput.addEventListener("input", function () {
            updateTreatmentLocationClearButton();
            scheduleTreatmentLocationSuggestions();
        });

        locationInput.addEventListener("keydown", function (event) {
            if (event.key === "Enter") {
                event.preventDefault();
                applyTreatmentLocationFromInput();
            }

            if (event.key === "Escape") hideTreatmentLocationSuggestions();
        });
    }

    const locationSuggestions = document.getElementById("treatment-location-suggestions");
    if (locationSuggestions) {
        locationSuggestions.addEventListener("click", function (event) {
            const button = event.target.closest("[data-location-suggestion-index]");
            if (!button) return;
            const suggestion = treatmentLocationSuggestions[Number(button.dataset.locationSuggestionIndex)];
            if (!suggestion || !locationInput) return;
            locationInput.value = suggestion.formatted;
            applyTreatmentLocationFromInput(suggestion);
        });
    }

    bindRangePair(
        "treatment-min-positive-range",
        "treatment-min-positive-input",
        applyTreatmentFiltersFromControls
    );
    bindRangePair(
        "treatment-min-healing-range",
        "treatment-min-healing-input",
        applyTreatmentFiltersFromControls
    );

    bindRangePair(
        "treatment-max-negative-range",
        "treatment-max-negative-input",
        applyTreatmentFiltersFromControls
    );

    bindTreatmentTableSortControls();
}

function updateTreatmentSortSelects() {
    const source = document.getElementById("treatment-sort-select");
    const value = source ? source.value : "distance:asc";

    [
        document.getElementById("treatment-sort-select"),
        document.getElementById("treatment-results-sort-select")
    ].filter(Boolean).forEach(function (select) {
        select.value = value;
    });

    updateTreatmentSortAvailability();
}

function hasActiveTreatmentSearchArea() {
    const radiusEnabledInput = document.getElementById("treatment-radius-enabled-input");

    return Boolean(currentTreatmentUserLocation) && (
        currentTreatmentLocationMode === "city"
        || (currentTreatmentLocationMode === "radius" && Boolean(radiusEnabledInput?.checked))
    );
}

function updateTreatmentSortAvailability() {
    const searchAreaActive = hasActiveTreatmentSearchArea();
    const sortSelects = [
        document.getElementById("treatment-sort-select"),
        document.getElementById("treatment-results-sort-select")
    ].filter(Boolean);

    sortSelects.forEach(function (select) {
        Array.from(select.options).forEach(function (option) {
            if (option.value.startsWith("matching_provider_count:")) {
                option.disabled = false;
            }
        });
    });

}

function scheduleTreatmentAutoApply(delay = 300) {
    clearTimeout(treatmentAutoApplyTimer);
    treatmentSearchRequestId += 1;
    setTreatmentSearchProgress(true);

    if (treatmentSearchController) {
        treatmentSearchController.abort();
    }

    treatmentAutoApplyTimer = setTimeout(runTreatmentFilterLoad, delay);
}

function scheduleTreatmentLocationSuggestions() {
    clearTimeout(treatmentLocationSuggestionTimer);
    const input = document.getElementById("treatment-location-input");
    const query = input ? String(input.value || "").trim() : "";

    if (query.length < 3) {
        hideTreatmentLocationSuggestions();
        return;
    }

    treatmentLocationSuggestionTimer = setTimeout(function () {
        loadTreatmentLocationSuggestions(query);
    }, 300);
}

async function loadTreatmentLocationSuggestions(query) {
    if (treatmentLocationSuggestionController) treatmentLocationSuggestionController.abort();
    treatmentLocationSuggestionController = new AbortController();

    try {
        const response = await fetch(`api/geocode_location.php?q=${encodeURIComponent(query)}`, {
            signal: treatmentLocationSuggestionController.signal
        });
        if (!response.ok) throw new Error("Standortvorschläge konnten nicht geladen werden.");
        const data = await response.json();
        treatmentLocationSuggestions = Array.isArray(data.results) ? data.results : [];
        renderTreatmentLocationSuggestions();
    } catch (error) {
        if (error.name !== "AbortError") hideTreatmentLocationSuggestions();
    }
}

function renderTreatmentLocationSuggestions() {
    const box = document.getElementById("treatment-location-suggestions");
    if (!box) return;
    box.innerHTML = treatmentLocationSuggestions.map(function (suggestion, index) {
        return `<button class="location-suggestion-button" type="button" role="option" data-location-suggestion-index="${index}">${escapeHtml(suggestion.formatted || "")}</button>`;
    }).join("");
    box.classList.toggle("is-hidden", treatmentLocationSuggestions.length === 0);
}

function hideTreatmentLocationSuggestions() {
    const box = document.getElementById("treatment-location-suggestions");
    if (box) box.classList.add("is-hidden");
}

function applyTreatmentFiltersFromControls() {
    scheduleTreatmentAutoApply(250);
}

function runTreatmentFilterLoad() {
    treatmentAutoApplyTimer = null;

    if (validateLocationDependentFilters()) {
        loadTreatmentResults();
    } else {
        setTreatmentSearchProgress(false);
    }
}

function bindTreatmentSmartSearchEvents() {
    const input = document.getElementById("treatment-alias-smart-input");
    const suggestionsBox = document.getElementById("treatment-alias-smart-suggestions");

    if (input) {
		input.addEventListener("input", function () {
			const query = String(input.value || "").trim();

            if (showOnlyTreatmentCompareSelection) {
                showOnlyTreatmentCompareSelection = false;
                currentTreatmentCompareMapData = null;
                currentTreatmentCompareMapKey = "";
                refreshTreatmentDisplay();
            }

			if (query === "") {
				treatmentAliasSmartSuggestController?.abort();
				treatmentSmartSearchOverride = null;
				treatmentAliasSmartSuggestions = [];
				hideTreatmentAliasSmartSuggestions();
				setTreatmentAliasSmartStatus("Suche nach direktem Therapienamen, Alias/Synonym oder Oberbegriff/Kombibegriff.");
				if (validateLocationDependentFilters()) loadTreatmentResults();

				return;
			}

			if (query.length < 2) {
				treatmentAliasSmartSuggestController?.abort();
				treatmentAliasSmartSuggestions = [];
				hideTreatmentAliasSmartSuggestions();
				return;
			}

			loadTreatmentAliasSmartSuggestions(query);
		});
	
        input.addEventListener("keydown", function (event) {
            if (event.key === "Enter") {
                event.preventDefault();
                applyTreatmentAliasSmartGroup("direct");
            }

            if (event.key === "Escape") {
                hideTreatmentAliasSmartSuggestions();
            }
        });

        input.addEventListener("focus", function () {
            if (treatmentAliasSmartSuggestions.length > 0) {
                renderTreatmentAliasSmartSuggestions(treatmentAliasSmartSuggestions, String(input.value || "").trim());
            }
        });
    }

    if (suggestionsBox) {
        suggestionsBox.addEventListener("click", function (event) {
            const itemButton = event.target.closest(".treatment-alias-smart-item-button");
            if (itemButton) {
                applyTreatmentAliasSmartItem(Number(itemButton.dataset.treatId), itemButton.textContent.trim());
                return;
            }
            const groupButton = event.target.closest(".treatment-alias-smart-group-button");

            if (!groupButton) {
                return;
            }

            event.preventDefault();
            applyTreatmentAliasSmartGroup(groupButton.dataset.groupKey || "direct");
        });
    }

    document.addEventListener("click", function (event) {
        const panel = event.target.closest(".treatment-alias-smart-panel");

        if (!panel) {
            hideTreatmentAliasSmartSuggestions();
        }
    });
}

async function loadTreatmentAliasSmartSuggestions(query) {
    try {
        if (treatmentAliasSmartSuggestController) {
            treatmentAliasSmartSuggestController.abort();
        }

        treatmentAliasSmartSuggestController = new AbortController();

        const params = new URLSearchParams();
        params.set("alias_suggest", "smart");
        params.set("q", query);

        const response = await fetch(`api/treatments_search.php?${params.toString()}`, {
            signal: treatmentAliasSmartSuggestController.signal
        });

        if (!response.ok) {
            throw new Error("Intelligente Suchvorschläge konnten nicht geladen werden.");
        }

        const data = await response.json();

        if (!data.ok || !Array.isArray(data.suggestions)) {
            treatmentAliasSmartSuggestions = [];
            renderTreatmentAliasSmartSuggestions([], query);
            return;
        }

        if (String(document.getElementById("treatment-alias-smart-input")?.value || "").trim() !== query) return false;
        treatmentAliasSmartSuggestions = data.suggestions;
        renderTreatmentAliasSmartSuggestions(treatmentAliasSmartSuggestions, query);
        return true;

    } catch (error) {
        if (error.name !== "AbortError") {
            console.warn("Intelligente Suchvorschläge konnten nicht geladen werden:", error);
        }
    }
}

function renderTreatmentAliasSmartSuggestions(suggestions, query) {
    const suggestionsBox = document.getElementById("treatment-alias-smart-suggestions");

    if (!suggestionsBox) {
        return;
    }

    const groupedSuggestions = groupTreatmentAliasSmartSuggestions(suggestions || [], query || "");
    const groupOrder = ["direct", "alias", "extended"];

    suggestionsBox.innerHTML = groupOrder.map(function (groupKey) {
        const group = groupedSuggestions[groupKey];
        const hasItems = group.items.length > 0;
        const itemsHtml = hasItems
            ? group.items.map(function (suggestion) {
                return `
                    <li class="treatment-alias-smart-item">
                        <button type="button" class="treatment-alias-smart-item-label treatment-alias-smart-item-button" data-treat-id="${Number(suggestion.treat_id)}">${escapeHtml(suggestion.label || "")}</button>
                    </li>
                `;
            }).join("")
            : `<li class="treatment-alias-smart-item treatment-alias-smart-item-empty">Keine Treffer in dieser Kategorie.</li>`;

        return `
            <section class="treatment-alias-smart-group" data-group-key="${escapeHtml(groupKey)}">
                <button
                    type="button"
                    class="treatment-alias-smart-group-button"
                    data-group-key="${escapeHtml(groupKey)}"
                >
                    <span class="treatment-alias-smart-group-title">${escapeHtml(group.label)}</span>
                    <span class="treatment-alias-smart-group-meta">${hasItems ? `${group.items.length} Vorschlag/Vorschläge anwenden` : "leere Suche anwenden"}</span>
                </button>

                <ul class="treatment-alias-smart-list">
                    ${itemsHtml}
                </ul>
            </section>
        `;
    }).join("");

    suggestionsBox.classList.remove("is-hidden");
}

function groupTreatmentAliasSmartSuggestions(suggestions, query) {
    const groups = {
        direct: {
            label: "Direkte Treffer",
            searchMode: "basic",
            searchValue: query,
            items: []
        },
        alias: {
            label: "Alias / Synonym",
            searchMode: "alias_direct",
            searchValue: query,
            items: []
        },
        extended: {
            label: "Oberbegriff / Kombibegriff",
            searchMode: "alias_extended",
            searchValue: query,
            items: []
        }
    };

    const seen = {
        direct: new Set(),
        alias: new Set(),
        extended: new Set()
    };

    suggestions.forEach(function (suggestion) {
        const groupKey = suggestion.group_key || "extended";

        if (!groups[groupKey]) {
            return;
        }

        const treatId = Number(suggestion.treat_id || 0);
        const label = String(suggestion.label || "").trim();
        const key = treatId ? `${groupKey}:id:${treatId}` : `${groupKey}:label:${label}`;

        if (seen[groupKey].has(key)) {
            return;
        }

        seen[groupKey].add(key);
        groups[groupKey].items.push(suggestion);
    });

    return groups;
}

function applyTreatmentAliasSmartItem(treatId, label) {
    if (!Number.isInteger(treatId) || treatId <= 0) return;
    treatmentAliasSmartSuggestController?.abort();
    treatmentSmartSearchOverride = { treatIds: [treatId], searchTerm: label, searchMode: "exact" };
    const input = document.getElementById("treatment-alias-smart-input");
    if (input) input.value = label;
    treatmentAliasSmartSuggestions = [];
    hideTreatmentAliasSmartSuggestions();
    setTreatmentAliasSmartStatus(`Suche aktiv: genau diese Therapie · „${label}“.`);
    if (validateLocationDependentFilters()) loadTreatmentResults();
}

async function applyTreatmentAliasSmartGroup(groupKey) {
    const input = document.getElementById("treatment-alias-smart-input");
    const query = input ? String(input.value || "").trim() : "";

    if (query === "") {
        treatmentSmartSearchOverride = null;
        treatmentAliasSmartSuggestions = [];
        hideTreatmentAliasSmartSuggestions();
        setTreatmentAliasSmartStatus("Suche nach direktem Therapienamen, Alias/Synonym oder Oberbegriff/Kombibegriff.");

        if (validateLocationDependentFilters()) {
            loadTreatmentResults();
        }

        return;
    }

    const loaded = await loadTreatmentAliasSmartSuggestions(query);
    if (!loaded || String(input?.value || "").trim() !== query) return;
    const groups = groupTreatmentAliasSmartSuggestions(treatmentAliasSmartSuggestions, query);
    const group = groups[groupKey] || groups.direct;

    const treatIds = group.items
        .map(function (suggestion) {
            return Number(suggestion.treat_id || 0);
        })
        .filter(function (treatId) {
            return Number.isFinite(treatId) && treatId > 0;
        });

    const uniqueTreatIds = Array.from(new Set(treatIds));

    treatmentSmartSearchOverride = {
        treatIds: uniqueTreatIds,
        searchTerm: query,
        searchMode: group.searchMode,
        searchGroup: groupKey
    };

    const countText = uniqueTreatIds.length === 1
        ? "1 Therapie"
        : `${uniqueTreatIds.length} Therapien`;

    setTreatmentAliasSmartStatus(`Suche aktiv: ${group.label} · ${countText} aus der Vorschlagsgruppe · „${query}“.`);

    hideTreatmentAliasSmartSuggestions();

    if (!validateLocationDependentFilters()) {
        return;
    }

    loadTreatmentResults();
}

function setTreatmentAliasSmartStatus(message) {
    const status = document.getElementById("treatment-alias-smart-status");

    if (status) {
        status.textContent = message;
    }
}

function hideTreatmentAliasSmartSuggestions() {
    const suggestionsBox = document.getElementById("treatment-alias-smart-suggestions");

    if (!suggestionsBox) {
        return;
    }

    suggestionsBox.classList.add("is-hidden");
}

function normalizeRadiusInput() {
    const radiusInput = document.getElementById("treatment-radius-input");

    if (!radiusInput) {
        return;
    }

    const radius = clampNumber(radiusInput.value, 1, 2000);
    radiusInput.value = String(radius);
}

function validateLocationDependentFilters() {
    const filters = getTreatmentFilters();

    if (!filters.onlyCurrentCity && filters.radiusKm <= 0) {
        return true;
    }

    if (!currentTreatmentUserLocation) {
        updateTreatmentLocationStatus("Bitte eine Adresse oder einen Ort eingeben.");
        return false;
    }

    if (filters.onlyCurrentCity && !getCurrentTreatmentCity()) {
        alert("Aus dem Kartenstandort konnte keine Stadt erkannt werden. Bitte gib den Standort eindeutiger ein, z. B. 50677 Köln.");

        setTreatmentLocationMode("radius");

        return false;
    }

    return true;
}

function bindTreatmentViewSwitchEvents() {
    document.getElementById("treatment-table-load-more-button")?.addEventListener("click", function () {
        visibleTreatmentTableCount += treatmentTableBatchSize;
        renderTreatmentResultsTable(getDisplayedTreatments(), true);
    });
    const cardButton = document.getElementById("treatment-card-view-button");
    const tableButton = document.getElementById("treatment-table-view-button");

    if (cardButton) {
        cardButton.addEventListener("click", function () {
            setTreatmentViewMode("cards", true);
        });
    }

    if (tableButton) {
        tableButton.addEventListener("click", function () {
            setTreatmentViewMode("table", true);
        });
    }
}


function bindTreatmentCompareControls() {
    const compareSelection = document.getElementById("treatment-compare-selection");
    const hitViewButton = document.getElementById("treatment-results-hit-view-button");
    const compareViewButton = document.getElementById("treatment-compare-show-button");
    const clearButton = document.getElementById("treatment-compare-clear-button");

    if (compareSelection) {
        compareSelection.addEventListener("click", function (event) {
            const removeButton = event.target.closest(".treatment-compare-chip-remove");

            if (removeButton) {
                removeTreatmentFromCompareSelection(Number(removeButton.getAttribute("data-treat-id")));
            }
        });
    }

    if (hitViewButton) {
        hitViewButton.addEventListener("click", function () {
            showOnlyTreatmentCompareSelection = false;
            refreshTreatmentDisplay();
        });
    }

    if (compareViewButton) {
        compareViewButton.addEventListener("click", function () {
            if (selectedTreatmentsForCompare.length === 0) {
                return;
            }

            showOnlyTreatmentCompareSelection = true;
            refreshTreatmentDisplay();
        });
    }

    if (clearButton) {
        clearButton.addEventListener("click", function () {
            selectedTreatmentsForCompare = [];
            showOnlyTreatmentCompareSelection = false;
            currentTreatmentCompareMapData = null;
            currentTreatmentCompareMapKey = "";
            refreshTreatmentDisplay();
        });
    }

    renderTreatmentCompareSelection();
}


function bindTreatmentCardContainerEvents() {
    const cardResults = document.getElementById("treatment-card-results");
    const loadMoreButton = document.getElementById("treatment-cards-load-more-button");

    if (!cardResults) {
        return;
    }

    if (loadMoreButton) {
        loadMoreButton.addEventListener("click", function () {
            visibleTreatmentCardCount += treatmentCardBatchSize;
            renderTreatmentCards(getDisplayedTreatments());
        });
    }

    cardResults.addEventListener("click", function (event) {
        const compareButton = event.target.closest(".treatment-compare-add-button");

        if (compareButton) {
            handleTreatmentCompareClick(compareButton);
            return;
        }

        const voteButton = event.target.closest(".treatment-card-vote-button");

        if (voteButton) {
            const treatmentName = voteButton.dataset.treatmentName || "";
            const voteType = voteButton.dataset.voteType || "";
            const treatId = Number(voteButton.dataset.treatId || 0);

            submitTreatmentVote(treatId, treatmentName, voteType, voteButton);
            return;
        }

    });
}

function bindTreatmentTableContainerEvents() {
    const tableBody = document.getElementById("treatment-results-body");

    if (!tableBody) {
        return;
    }

    tableBody.closest("#treatment-table-results-section").addEventListener("click", function (event) {
        const compareButton = event.target.closest(".treatment-compare-add-button");

        if (compareButton) {
            handleTreatmentCompareClick(compareButton);
            return;
        }

        const voteButton = event.target.closest(".treatment-table-vote-button, .treatment-card-vote-button");
        if (voteButton) {
            submitTreatmentVote(
                Number(voteButton.dataset.treatId || 0),
                voteButton.dataset.treatmentName || "Therapie",
                voteButton.dataset.voteType || "",
                voteButton
            );
        }
    });
}

function setTreatmentViewMode(viewMode, remember = false) {
    if (remember) {
        try { localStorage.setItem("lcn_result_view_preference", viewMode); } catch (_) {}
    }
    currentViewMode = treatmentMobileResults.matches || viewMode === "table" ? "table" : "cards";

    const cardSection = document.getElementById("treatment-card-results-section");
    const tableSection = document.getElementById("treatment-table-results-section");
    const cardButton = document.getElementById("treatment-card-view-button");
    const tableButton = document.getElementById("treatment-table-view-button");

    if (cardSection) {
        cardSection.classList.toggle("is-hidden", currentViewMode !== "cards");
    }

    if (tableSection) {
        tableSection.classList.toggle("is-hidden", currentViewMode !== "table");
    }

    if (cardButton) {
        cardButton.classList.toggle("is-active", currentViewMode === "cards");
    }

    if (tableButton) {
        tableButton.classList.toggle("is-active", currentViewMode === "table");
    }

    renderCurrentTreatmentView();
}

function getDisplayedTreatments() {
    return showOnlyTreatmentCompareSelection ? selectedTreatmentsForCompare : currentTreatments;
}

function refreshTreatmentDisplay() {
    const displayedTreatments = getDisplayedTreatments();

    renderCurrentTreatmentView();
    renderTreatmentCompareSelection();

    renderTreatmentMap(
        displayedTreatments,
        getTreatmentMapDataForCurrentView(displayedTreatments)
    );

    refreshTreatmentCompareMapDataIfNeeded(displayedTreatments);
}

function renderCurrentTreatmentView() {
    const tableBody = document.getElementById("treatment-results-body");
    const cardResults = document.getElementById("treatment-card-results");
    const displayedTreatments = getDisplayedTreatments();

    if (currentViewMode === "cards") {
        if (tableBody) {
            LCNSearchOnlineGroups.resetTable(tableBody);
            tableBody.innerHTML = "";
        }

        renderTreatmentCards(displayedTreatments);
        return;
    }

    if (cardResults) {
        cardResults.innerHTML = "";
    }

    renderTreatmentResultsTable(displayedTreatments);
}

function bindRangePair(rangeId, numberId, onChangeCallback) {
    const rangeInput = document.getElementById(rangeId);
    const numberInput = document.getElementById(numberId);

    if (!rangeInput || !numberInput) {
        return;
    }

    rangeInput.addEventListener("input", function () {
        numberInput.value = rangeInput.value;
    });

    rangeInput.addEventListener("change", onChangeCallback);

    numberInput.addEventListener("input", function () {
        const clampedValue = clampNumber(numberInput.value, 0, 100);
        rangeInput.value = clampedValue;
    });

    numberInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
            const clampedValue = clampNumber(numberInput.value, 0, 100);
            numberInput.value = clampedValue;
            rangeInput.value = clampedValue;
            onChangeCallback();
        }
    });

    numberInput.addEventListener("blur", function () {
        const clampedValue = clampNumber(numberInput.value, 0, 100);
        numberInput.value = clampedValue;
        rangeInput.value = clampedValue;
    });
}

function populateTreatmentCategorySelect(categories) {
    const categorySelect = document.getElementById("treatment-category-select");

    if (!categorySelect) {
        return;
    }

    const currentValue = categorySelect.value;

    categorySelect.innerHTML = `
        <option value="">Alle Kategorien</option>
        ${(categories || []).map(function (category) {
            return `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`;
        }).join("")}
    `;

    categorySelect.value = currentValue;
}

function populateTreatmentSubcategorySelect() {
    const field = document.getElementById("treatment-subcategory-field");
    const select = document.getElementById("treatment-subcategory-select");
    if (!field || !select) return;
    const category = document.getElementById("treatment-category-select")?.value || "";
    const options = [...new Set(filterValues("treatment-category-select").flatMap(c => currentSubcategoriesByCategory[c] || []))];
    const previous = select.value;
    select.innerHTML = '<option value="">Alle Unterkategorien</option>' + options.map(value =>
        `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
    select.value = options.includes(previous) ? previous : "";
    select.disabled = options.length === 0;
    field.hidden = options.length === 0;
}

function getTreatmentFilters() {
    const sortSelect = document.getElementById("treatment-sort-select");
    const categorySelect = document.getElementById("treatment-category-select");
    const minPositiveInput = document.getElementById("treatment-min-positive-input");
    const minHealingInput = document.getElementById("treatment-min-healing-input");
    const maxNegativeInput = document.getElementById("treatment-max-negative-input");
    const minProviderInput = document.getElementById("treatment-min-provider-input");
    const onlyWithProviderInput = document.getElementById("treatment-only-with-provider-input");
    const mappedProvidersOnlyInput = document.getElementById("treatment-mapped-providers-only-input");
    const radiusEnabledInput = document.getElementById("treatment-radius-enabled-input");
    const radiusInput = document.getElementById("treatment-radius-input");
    const includeNoCoordsInput = document.getElementById("treatment-include-no-coords-input");

    const sortValue = sortSelect ? sortSelect.value : "distance:asc";
    const sortParts = sortValue.split(":");

    const onlyWithProvider = onlyWithProviderInput ? onlyWithProviderInput.checked : false;

    let minProviderCount = minProviderInput
        ? Math.max(0, Number(minProviderInput.value || 0))
        : 0;

    if (onlyWithProvider) {
        minProviderCount = Math.max(1, minProviderCount);
    }

    return {
        sortKey: sortParts[0] || "distance",
        sortDirection: sortParts[1] || "asc",
		searchTerm: "",
        category: categorySelect ? String(categorySelect.value || "").trim() : "",
        subcategory: document.getElementById("treatment-subcategory-select")?.value || "",
        onlyCurrentCity: currentTreatmentLocationMode === "city",
        radiusKm: currentTreatmentLocationMode === "radius" && radiusEnabledInput && radiusEnabledInput.checked && radiusInput
            ? clampNumber(radiusInput.value, 1, 2000)
            : 0,
        minPositiveRatio: minPositiveInput ? clampNumber(minPositiveInput.value, 0, 100) : 0,
        minHealingRatio: minHealingInput ? clampNumber(minHealingInput.value, 0, 100) : 0,
        maxNegativeRatio: maxNegativeInput ? clampNumber(maxNegativeInput.value, 0, 100) : 100,
        minProviderCount: minProviderCount,
        onlyWithProvider: onlyWithProvider,
        mappedProvidersOnly: Boolean(mappedProvidersOnlyInput?.checked),
        includeNoCoords: Boolean(includeNoCoordsInput?.checked)
            && Boolean(radiusEnabledInput?.checked)
            && !Boolean(mappedProvidersOnlyInput?.checked)
    };
}

function applyClientSideTreatmentSort() {
    const filters = getTreatmentFilters();
    const directionFactor = filters.sortDirection === "desc" ? -1 : 1;

    currentTreatments.sort(function (a, b) {
        let result=0;
        if(filters.sortKey==="name")result=treatmentNameCollator.compare(a.behandlung||"",b.behandlung||"");
        else if(filters.sortKey==="positive_ratio")result=Number(a.positive_ratio||0)-Number(b.positive_ratio||0);
        else if(filters.sortKey==="negative_ratio")result=Number(a.negative_ratio||0)-Number(b.negative_ratio||0);
        else if(filters.sortKey==="total_votes")result=Number(a.total_votes||0)-Number(b.total_votes||0);
        else if(filters.sortKey==="provider_count")result=Number(a.provider_count||0)-Number(b.provider_count||0);
        else if(filters.sortKey==="matching_provider_count")result=Number(a.matching_provider_count||0)-Number(b.matching_provider_count||0);
        else if(filters.sortKey==="distance"){
            const onlineOrder = Number(b.online_at_home) - Number(a.online_at_home);
            if (onlineOrder) return onlineOrder;
            const distanceA=a.nearest_provider_distance_km===null?Infinity:Number(a.nearest_provider_distance_km);
            const distanceB=b.nearest_provider_distance_km===null?Infinity:Number(b.nearest_provider_distance_km);
            result=Number.isFinite(distanceA)||Number.isFinite(distanceB)?distanceA-distanceB:0;
        }
        return result===0?treatmentNameCollator.compare(a.behandlung||"",b.behandlung||""):result*directionFactor;
    });
}

function resetTreatmentFilters() {
    clearTimeout(treatmentAutoApplyTimer);
    treatmentAutoApplyTimer = null;

    if (treatmentAliasSmartSuggestController) {
        treatmentAliasSmartSuggestController.abort();
        treatmentAliasSmartSuggestController = null;
    }

    treatmentSmartSearchOverride = null;
    treatmentAliasSmartSuggestions = [];
    showOnlyTreatmentCompareSelection = false;
    currentTreatmentCompareMapData = null;
    currentTreatmentCompareMapKey = "";
    currentTreatmentTableSortKey = null;
    currentTreatmentTableSortDirection = "asc";
    hideTreatmentAliasSmartSuggestions();
    setInputValue("treatment-alias-smart-input", "");
    setTreatmentAliasSmartStatus("Suche nach direktem Therapienamen, Alias/Synonym oder Oberbegriff/Kombibegriff.");
    setInputValue("treatment-sort-select", "distance:asc");
    setInputValue("treatment-community-status-select", "all");
    setInputValue("treatment-category-select", "");
    setInputValue("treatment-subcategory-select", "");
    populateTreatmentSubcategorySelect();
    setInputValue("treatment-min-positive-range", "0");
    setInputValue("treatment-min-healing-range", "0");
    setInputValue("treatment-min-positive-input", "0");
    setInputValue("treatment-min-healing-input", "0");
    setInputValue("treatment-max-negative-range", "100");
    setInputValue("treatment-max-negative-input", "100");
    setInputValue("treatment-min-provider-input", "0");
    setInputValue("treatment-radius-input", "100");

    const onlyWithProviderInput = document.getElementById("treatment-only-with-provider-input");
    const radiusEnabledInput = document.getElementById("treatment-radius-enabled-input");
    const mappedProvidersOnlyInput = document.getElementById("treatment-mapped-providers-only-input");
    const includeNoCoordsInput = document.getElementById("treatment-include-no-coords-input");

    if (onlyWithProviderInput) {
        onlyWithProviderInput.checked = false;
    }

    if (mappedProvidersOnlyInput) {
        mappedProvidersOnlyInput.checked = false;
    }

    if (includeNoCoordsInput) {
        includeNoCoordsInput.checked = false;
    }

    if (radiusEnabledInput) {
        radiusEnabledInput.checked = false;
    }

    setTreatmentLocationMode("radius");
    updateTreatmentRadiusInputState();
    updateTreatmentSortSelects();
    loadTreatmentResults();
}

function bindTreatmentTableSortControls() {
    const table = document.querySelector(".treatment-results-table");
    if (!table) return;

    table.parentElement.addEventListener("click", function (event) {
        const button = event.target.closest("[data-table-sort-key]");
        if (!button) return;

        const key = button.dataset.tableSortKey;
        if (key === "experience" || key === "experience-negative") {
            let hint = document.getElementById("treatment-experience-sort-hint");
            if (!hint) {
                hint = document.createElement("p");
                hint.id = "treatment-experience-sort-hint";
                hint.setAttribute("role", "status");
                hint.textContent = "Bitte klicke auf den Wert, nach dem du sortieren möchtest: Heilung, Verbesserung, Neutral, Verschlechterung oder N (Anzahl der Angaben).";
                table.parentElement.insertBefore(hint, table);
            }
            return;
        }
        visibleTreatmentTableCount = treatmentTableBatchSize;
        if (currentTreatmentTableSortKey === key) {
            currentTreatmentTableSortDirection = currentTreatmentTableSortDirection === "asc" ? "desc" : "asc";
        } else {
            currentTreatmentTableSortKey = key;
            currentTreatmentTableSortDirection = [
                "experience",
                "experience-negative",
                "healing_ratio", "positive_ratio", "neutral_ratio", "negative_ratio", "total_votes",
                "provider",
                "provider-total",
                "provider-area"
            ].includes(key) ? "desc" : "asc";
        }

        renderTreatmentResultsTable(getDisplayedTreatments());
    });
}

function setInputValue(id, value) {
    const element = document.getElementById(id);

    if (!element) {
        return;
    }

    element.value = value;
}

function buildTreatmentTableRowHtml(treatment, rank, presentation) {
    const treatmentName = escapeHtml(treatment.behandlung || "Unbekannte Therapie");
    const categoryHtml = buildTreatmentCategoryHtml(treatment, getTreatmentTableCategoryField(treatment));
    const experienceHtml = buildTreatmentExperienceHtml(treatment, presentation.experienceMode);
    const providerHtml = buildTreatmentProviderHtml(treatment);
    const metricHtml = presentation.isMobile
        ? buildTreatmentMobileMetricHtml(treatment, presentation.metricMode)
        : buildTreatmentDistanceLocationHtml(treatment);
    const isSelected = isTreatmentSelectedForCompare(treatment.treat_id);

    return `
        <tr data-treat-id="${treatment.treat_id}">
            <td class="treatment-table-rank">${rank}</td>
            <td class="treatment-table-name">
                <div class="treatment-table-name-stack">
					<div class="treatment-table-name-line">
                        ${treatment.is_community_preview?`<strong>${treatmentName}</strong>`:`<a class="treatment-table-detail-link" href="${treatmentDetailUrl(treatment)}">${treatmentName}</a>`}
                        ${treatment.is_community_preview || treatment.review_pending?`<span class="community-preview-badge">${treatment.is_community_preview?'Noch nicht geprüft':'Prüfung ausstehend'}</span>`:''}
                    </div>
                    ${treatment.online_at_home ? `<span class="lcn-online-badge">${LCNOnline.appointmentLabel}</span>` : ""}
                    <button
                        type="button"
                        class="treatment-compare-add-button treatment-compare-add-button-table ${isSelected ? "is-selected" : ""}"
                        data-treat-id="${escapeHtml(treatment.treat_id)}"
                    >
                        ${isSelected ? "Ausgewählt" : "+ vergleichen"}
                    </button>
                </div>
            </td>
            <td class="treatment-table-category">${categoryHtml}</td>
            <td>${experienceHtml}</td>
            <td>${providerHtml}</td>
            <td>${metricHtml}</td>
        </tr>
    `;
}

function buildTreatmentMobileMetricHtml(treatment, mode) {
    if (mode === "provider-total") {
        return `<div class="treatment-table-mobile-provider-count">${Number(treatment.provider_count ?? 0)}</div>`;
    }

    if (mode === "provider-area") {
        const totalCount = Number(treatment.total_provider_count ?? treatment.provider_count ?? 0);
        const matchingCount = hasActiveTreatmentSearchArea()
            ? Number(treatment.matching_provider_count ?? 0)
            : totalCount;
        return `
            <div class="treatment-table-mobile-provider-count">${matchingCount}</div>
            <div class="treatment-table-muted">von ${totalCount}</div>
        `;
    }

    return buildTreatmentDistanceLocationHtml(treatment);
}

function updateTreatmentMobileTablePresentation() {
    const table = document.getElementById("treatment-results-body")?.parentElement;
    const filters = getTreatmentFilters();
    const experienceButton = document.getElementById("treatment-table-experience-button");
    const experienceHeading = document.getElementById("treatment-table-experience-heading");
    const metricButton = document.getElementById("treatment-table-metric-button");
    const metricHeading = document.getElementById("treatment-table-metric-heading");
    const providerHeading = document.getElementById("treatment-table-provider-heading");
    const isMobile = window.matchMedia("(max-width: 760px)").matches;
    const experienceMode = isMobile && filters.sortKey === "negative_ratio" ? "negative" : isMobile ? "positive" : "all";
    let metricMode = "location";

    if (isMobile && filters.sortKey === "provider_count") {
        metricMode = "provider-total";
    } else if (isMobile && filters.sortKey === "matching_provider_count") {
        metricMode = "provider-area";
    }

    if (table) {
        table.dataset.mobileMetric = metricMode;
        table.dataset.mobileExperience = experienceMode;
    }

    if (experienceButton) {
        experienceButton.dataset.tableSortKey = experienceMode === "negative" ? "experience-negative" : "experience";
    }

    if (experienceHeading) {
        experienceHeading.textContent = "Erfahrung";
    }

    if (metricButton) {
        metricButton.dataset.tableSortKey = metricMode;
    }

    if (metricHeading) {
        metricHeading.textContent = metricMode === "provider-total"
            ? "Behandler:innen gesamt"
            : metricMode === "provider-area"
                ? "Im Suchgebiet"
                : "Entfernung / Ort";
    }

    if (providerHeading) {
        const searchAreaActive = hasActiveTreatmentSearchArea() || filters.sortKey === "matching_provider_count";
        providerHeading.textContent = searchAreaActive ? "Suchgebiet / Gesamt" : "Behandler:innen gesamt";
        providerHeading.title = searchAreaActive
            ? "Behandler:innen im aktiven Suchgebiet / Behandler:innen insgesamt"
            : "Behandler:innen insgesamt";
    }

    return { isMobile, metricMode, experienceMode };
}


function buildTreatmentDistanceLocationHtml(treatment) {
    const distanceText = treatment.nearest_provider_distance_km === null
        ? ""
        : `<div class="treatment-table-main-value">${escapeHtml(formatDistanceKm(treatment.nearest_provider_distance_km))}</div>`;

    const cityText = treatment.nearest_provider && treatment.nearest_provider.loc_city
        ? `<div class="treatment-table-muted">${escapeHtml(treatment.nearest_provider.loc_city)}</div>`
        : "";

    if (!distanceText && !cityText) {
        return `<span class="treatment-table-muted">—</span>`;
    }

    return `
        <div class="treatment-table-stacked-cell">
            ${distanceText}
            ${cityText}
        </div>
    `;
}

function renderTreatmentResultsTable(treatments, append = false) {
    const tableBody = document.getElementById("treatment-results-body");
    const loadMoreButton = document.getElementById("treatment-table-load-more-button");
    const remainingCount = showOnlyTreatmentCompareSelection ? 0 : Math.max(0, (treatments?.length || 0) - visibleTreatmentTableCount);
    if (loadMoreButton) {
        loadMoreButton.classList.toggle("is-hidden", remainingCount === 0);
        loadMoreButton.textContent = `Weitere ${Math.min(treatmentTableBatchSize, remainingCount)} Therapien laden (${remainingCount} weitere)`;
    }

    if (!tableBody) {
        return;
    }

    const presentation = updateTreatmentMobileTablePresentation();

    if (treatmentMobileResults.matches || !treatments?.length) LCNSearchOnlineGroups.resetTable(tableBody);
    if (!treatments || treatments.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="6">${treatmentResultsMessage}</td>
            </tr>
        `;
        return;
    }

    const ranks = new Map(currentTreatments.map((treatment, index) => [Number(treatment.treat_id), index]));
    const rows = treatments.map(function (treatment, index) {
        const globalIndex = ranks.get(Number(treatment.treat_id)) ?? -1;
        return { treatment, rank: globalIndex >= 0 ? globalIndex + 1 : index + 1, originalIndex: index };
    });

    sortTreatmentTableRows(rows);
    updateTreatmentTableSortHeaders();

    const visibleRows = showOnlyTreatmentCompareSelection ? rows : rows.slice(0, visibleTreatmentTableCount);
    if (!treatmentMobileResults.matches) {
        LCNSearchOnlineGroups.renderTables(tableBody, rows, visibleRows.length,
            row => row.treatment.online_at_home,
            row => buildTreatmentTableRowHtml(row.treatment, row.rank, presentation), treatmentOnlineGroupLabels);
        return;
    }
    const startIndex = append ? tableBody.querySelectorAll("tr[data-treat-id]").length : 0;
    const html = visibleRows.slice(startIndex).map(function (row) {
        return buildTreatmentTableRowHtml(row.treatment, row.rank, presentation);
    }).join("");
    if (append) tableBody.insertAdjacentHTML("beforeend", html);
    else tableBody.innerHTML = html;
}

function sortTreatmentTableRows(rows) {
    if (!currentTreatmentTableSortKey) return rows;
    const factor = currentTreatmentTableSortDirection === "desc" ? -1 : 1;

    rows.sort(function (rowA, rowB) {
        const a = rowA.treatment;
        const b = rowB.treatment;
        let result = 0;

        if (currentTreatmentTableSortKey === "rank") result = rowA.rank - rowB.rank;
        else if (currentTreatmentTableSortKey === "name") result = String(a.behandlung || "").localeCompare(String(b.behandlung || ""), "de", { sensitivity: "base" });
        else if (currentTreatmentTableSortKey === "subcategory") result = String(a.unterkategorie || "").localeCompare(String(b.unterkategorie || ""), "de", { sensitivity: "base" });
        else if (currentTreatmentTableSortKey === "category") result = String(a[getTreatmentTableCategoryField(a)] || "").localeCompare(String(b[getTreatmentTableCategoryField(b)] || ""), "de", { sensitivity: "base" });
        else if (["healing_ratio", "positive_ratio", "neutral_ratio", "negative_ratio", "total_votes"].includes(currentTreatmentTableSortKey)) result = Number(a[currentTreatmentTableSortKey] || 0) - Number(b[currentTreatmentTableSortKey] || 0);
        else if (currentTreatmentTableSortKey === "experience") result = Number(a.positive_ratio || 0) - Number(b.positive_ratio || 0) || Number(a.total_votes || 0) - Number(b.total_votes || 0);
        else if (currentTreatmentTableSortKey === "experience-negative") result = Number(a.negative_ratio || 0) - Number(b.negative_ratio || 0) || Number(a.total_votes || 0) - Number(b.total_votes || 0);
        else if (currentTreatmentTableSortKey === "provider") result = Number(a.matching_provider_count || a.provider_count || 0) - Number(b.matching_provider_count || b.provider_count || 0);
        else if (currentTreatmentTableSortKey === "provider-total") result = Number(a.provider_count || 0) - Number(b.provider_count || 0);
        else if (currentTreatmentTableSortKey === "provider-area") {
            const countA = hasActiveTreatmentSearchArea() ? Number(a.matching_provider_count || 0) : Number(a.total_provider_count ?? a.provider_count ?? 0);
            const countB = hasActiveTreatmentSearchArea() ? Number(b.matching_provider_count || 0) : Number(b.total_provider_count ?? b.provider_count ?? 0);
            result = countA - countB;
        }
        else if (currentTreatmentTableSortKey === "location") {
            const onlineOrder = Number(b.online_at_home) - Number(a.online_at_home);
            if (onlineOrder) return onlineOrder;
            const distanceA = a.nearest_provider_distance_km === null ? Infinity : Number(a.nearest_provider_distance_km);
            const distanceB = b.nearest_provider_distance_km === null ? Infinity : Number(b.nearest_provider_distance_km);
            result = distanceA - distanceB;
            if (!Number.isFinite(distanceA) && !Number.isFinite(distanceB)) {
                result = String(a.nearest_provider?.loc_city || "").localeCompare(String(b.nearest_provider?.loc_city || ""), "de", { sensitivity: "base" });
            }
        }

        return result === 0 ? rowA.originalIndex - rowB.originalIndex : result * factor;
    });
    return rows;
}

function updateTreatmentTableSortHeaders() {
    document.querySelectorAll("[data-table-sort-key]").forEach(function (button) {
        const active = button.dataset.tableSortKey === currentTreatmentTableSortKey;
        button.classList.toggle("is-active", active);
        if (button.closest(".lcn-experience")) {
            button.dataset.sortDirection = active ? currentTreatmentTableSortDirection : "";
            button.setAttribute("aria-pressed", String(active));
        }
    });
}

function renderTreatmentCards(treatments) {
    const cardResults = document.getElementById("treatment-card-results");
    const loadMoreButton = document.getElementById("treatment-cards-load-more-button");

    if (!cardResults) {
        return;
    }

    if (!treatments || treatments.length === 0) {
        cardResults.innerHTML = `
            <p class="treatment-empty-state">${treatmentResultsMessage}</p>
        `;
        if (loadMoreButton) loadMoreButton.classList.add("is-hidden");
        return;
    }

    const visibleTreatments = showOnlyTreatmentCompareSelection
        ? treatments
        : treatments.slice(0, visibleTreatmentCardCount);

    cardResults.innerHTML = LCNSearchOnlineGroups.renderCards(treatments, visibleTreatments.length,
        treatment => treatment.online_at_home, buildTreatmentCardHtml, treatmentOnlineGroupLabels);

    if (loadMoreButton) {
        const remainingCount = Math.max(0, treatments.length - visibleTreatments.length);
        const nextCount = Math.min(treatmentCardBatchSize, remainingCount);
        loadMoreButton.textContent = `Weitere ${nextCount} Kacheln laden`;
        loadMoreButton.classList.toggle("is-hidden", showOnlyTreatmentCompareSelection || remainingCount === 0);
    }
}

function buildTreatmentCardHtml(treatment, index) {
    const treatmentName = escapeHtml(treatment.behandlung || "Unbekannte Therapie")+(treatment.review_pending?' <span class="community-preview-badge">Prüfung ausstehend</span>':'');
    const rawTreatmentName = escapeHtmlAttribute(treatment.behandlung || "");
    const categoryHtml = buildTreatmentCategoryHtml(treatment);
    const providerHtml = buildTreatmentProviderHtml(treatment);
    const category = escapeHtml(String(treatment.typ || "").trim() || "Keine Kategorie angegeben");
    const subcategory = escapeHtml(String(treatment.unterkategorie || "").trim() || "Keine Unterkategorie angegeben");
    const providerCount = Number(treatment.total_provider_count ?? treatment.provider_count ?? 0);
    const providerCountLabel = providerCount === 1 ? "1 Behandler:in insgesamt" : `${providerCount} Behandler:innen insgesamt`;

    const totalVotes = Number(treatment.total_votes ?? 0);
    const positiveRatio = Number(treatment.positive_ratio ?? 0);
    const neutralRatio = Number(treatment.neutral_ratio ?? 0);
    const negativeRatio = Number(treatment.negative_ratio ?? 0);

    const pro = Number(treatment.pro ?? 0);
    const neutral = Number(treatment.neutral ?? 0);
    const contra = Number(treatment.contra ?? 0);
    const ownVote = ['pro', 'neutral', 'contra'].includes(treatment.own_vote) ? treatment.own_vote : null;

    const communityBadge=treatment.is_community_preview?'<span class="community-preview-badge">Community-Vorschlag · noch nicht geprüft</span>':'';
    const treatmentTitle=treatment.is_community_preview?treatmentName:`<a class="treatment-card-title-link" href="${treatmentDetailUrl(treatment)}">${treatmentName}</a>`;
    const distanceHtml = treatment.nearest_provider_distance_km === null
        ? ""
        : `<span class="treatment-card-muted">Nächster Behandler: ${escapeHtml(formatDistanceKm(treatment.nearest_provider_distance_km))}</span>`;

    return `
        <article class="treatment-card${treatment.is_community_preview ? " is-community-preview" : ""}" data-treat-id="${treatment.treat_id}">
            <div class="treatment-card-accent"></div>

            <div class="treatment-card-main-header">
                <div class="treatment-card-rank-large">
                    <strong>#${index + 1}</strong>
                    <span>Rang</span>
                </div>

                <div class="treatment-card-title-area">
                    <h3 class="treatment-card-title">${treatmentTitle}</h3>
                    ${treatment.online_at_home ? `<span class="lcn-online-badge">${LCNOnline.appointmentLabel}</span>` : ""}
                    ${communityBadge}

                    <div class="treatment-card-meta">
                        ${distanceHtml}
                    </div>
                </div>

                <div class="treatment-card-provider-summary">
                    <span class="treatment-card-provider-summary-label">Behandler:innen</span>
                    <div class="treatment-card-provider-detail">
                        ${providerHtml}
                    </div>
                </div>

            </div>

            <div class="treatment-card-content-grid">
                <section class="treatment-card-info-panel treatment-card-classification-panel">
                    <h4 class="treatment-card-section-heading">Einordnung</h4>

                    <div class="treatment-card-classification-list">
                    <div class="treatment-card-info-block">
                        <div class="treatment-card-mini-label">Kategorie</div>
                        <div class="treatment-card-classification-value">${category}</div>
                    </div>

                    <div class="treatment-card-info-block">
                        <div class="treatment-card-mini-label">Unterkategorie</div>
                        <div class="treatment-card-classification-value">${subcategory}</div>
                    </div>
                    </div>
                </section>

                <section class="treatment-card-info-panel treatment-card-rating-panel"><h4 class="treatment-card-section-heading">Erfahrungen</h4>${LCNExperience.html('treatment', treatment.treat_id)}</section>
            </div>



            <footer class="treatment-card-footer treatment-card-footer-with-compare">
                <button
                    type="button"
                    class="treatment-compare-add-button ${isTreatmentSelectedForCompare(treatment.treat_id) ? "is-selected" : ""}"
                    data-treat-id="${escapeHtml(treatment.treat_id)}"
                >
                    ${isTreatmentSelectedForCompare(treatment.treat_id) ? "Ausgewählt" : "+ vergleichen"}
                </button>
            </footer>
        </article>
    `;
}

function handleTreatmentCompareClick(button) {
    const treatId = Number(button.getAttribute("data-treat-id"));

    if (!treatId) {
        return;
    }

    const treatment = currentTreatments.find(function (currentTreatment) {
        return Number(currentTreatment.treat_id) === treatId;
    }) || selectedTreatmentsForCompare.find(function (selectedTreatment) {
        return Number(selectedTreatment.treat_id) === treatId;
    });

    if (treatment) {
        addTreatmentToCompareSelection(treatment);
    }
}

function addTreatmentToCompareSelection(treatment) {
    const treatId = Number(treatment.treat_id);

    if (!treatId) {
        return;
    }

    if (!isTreatmentSelectedForCompare(treatId)) {
        if (selectedTreatmentsForCompare.length >= treatmentCompareMaxItems) {
            alert(`Du kannst maximal ${treatmentCompareMaxItems} Therapien gleichzeitig vergleichen.`);
            return;
        }

        selectedTreatmentsForCompare.push({ ...treatment });
		currentTreatmentCompareMapData = null;
        currentTreatmentCompareMapKey = "";
    }

    renderTreatmentCompareSelection();
    refreshTreatmentDisplay();
}

function removeTreatmentFromCompareSelection(treatId) {
    selectedTreatmentsForCompare = selectedTreatmentsForCompare.filter(function (treatment) {
        return Number(treatment.treat_id) !== Number(treatId);
    });
    
	currentTreatmentCompareMapData = null;
    currentTreatmentCompareMapKey = "";
	
    if (selectedTreatmentsForCompare.length === 0) {
        showOnlyTreatmentCompareSelection = false;
    }

    refreshTreatmentDisplay();
}

function isTreatmentSelectedForCompare(treatId) {
    return selectedTreatmentsForCompare.some(function (treatment) {
        return Number(treatment.treat_id) === Number(treatId);
    });
}

function syncSelectedTreatmentsWithCurrentResults() {
    if (selectedTreatmentsForCompare.length === 0) {
        showOnlyTreatmentCompareSelection = false;
        return;
    }

    selectedTreatmentsForCompare = selectedTreatmentsForCompare.map(function (selectedTreatment) {
        const freshTreatment = currentTreatments.find(function (currentTreatment) {
            return Number(currentTreatment.treat_id) === Number(selectedTreatment.treat_id);
        });

        return freshTreatment ? { ...freshTreatment } : selectedTreatment;
    });
}

function renderTreatmentCompareSelection() {
    const container = document.getElementById("treatment-compare-selection");
    const chipsContainer = document.getElementById("treatment-compare-chips");
    const statusElement = document.getElementById("treatment-compare-status");
    const hitViewButton = document.getElementById("treatment-results-hit-view-button");
    const compareViewButton = document.getElementById("treatment-compare-show-button");
    const clearButton = document.getElementById("treatment-compare-clear-button");

    const hasSelection = selectedTreatmentsForCompare.length > 0;

    if (container) {
        container.classList.toggle("is-hidden", !hasSelection);
    }

    if (chipsContainer) {
        chipsContainer.innerHTML = hasSelection
            ? selectedTreatmentsForCompare.map(function (treatment) {
                const name = treatment.behandlung || "Unbekannte Therapie";

                return `
                    <span class="treatment-compare-chip">
                        <span class="treatment-compare-chip-name">${escapeHtml(name)}</span>
                        <button
                            type="button"
                            class="treatment-compare-chip-remove"
                            data-treat-id="${escapeHtml(treatment.treat_id)}"
                            aria-label="${escapeHtml(name)} aus Vergleich entfernen"
                        >
                            ×
                        </button>
                    </span>
                `;
            }).join("")
            : "";
    }

    if (statusElement) {
        statusElement.textContent = hasSelection
            ? `${selectedTreatmentsForCompare.length} von ${treatmentCompareMaxItems} Therapien ausgewählt.`
            : "";
    }

    if (hitViewButton) {
        hitViewButton.classList.toggle("is-active", !showOnlyTreatmentCompareSelection);
    }

    if (compareViewButton) {
        compareViewButton.disabled = !hasSelection;
        compareViewButton.classList.toggle("is-active", showOnlyTreatmentCompareSelection);
    }

    if (clearButton) {
        clearButton.disabled = !hasSelection;
    }
}

async function submitTreatmentVote(treatId, treatmentName, voteType, button) {
    const treatment = currentTreatments.find(item => item.treat_id === Number(treatId));
    if (treatment?.nd_id) { location.href=treatmentDetailUrl(treatment)+'#wirkung'; return; }
    if (!treatId || !treatmentName || !voteType || !button) {
        return;
    }

    const voteContainer = button.closest(".treatment-card, tr");
    const buttonsInCard = voteContainer
        ? voteContainer.querySelectorAll(".treatment-card-vote-button, .treatment-table-vote-button")
        : [button];

    buttonsInCard.forEach(function (cardButton) {
        cardButton.disabled = true;
        cardButton.classList.add("is-saving");
    });

    try {
        const isCommunity=treatId<0;
        const response = await fetch(isCommunity?"api/vote_community_submission.php":"api/inc_votes_db.php", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                ...(isCommunity?{submission_id:Math.abs(treatId)}:{treat_id:treatId}),
                type: voteType
            })
        });

        const result = await response.json();

        if (!response.ok || result.error) {
            throw new Error(result.message || "Bewertung konnte nicht gespeichert werden.");
        }

        if(isCommunity){await loadTreatmentResults();}else{await refreshSingleTreatment(treatId, result.vote);}

    } catch (error) {
        console.error("Fehler beim Speichern der Bewertung:", error);
        alert("Die Bewertung konnte nicht gespeichert werden.");
    } finally {
        buttonsInCard.forEach(function (cardButton) {
            cardButton.disabled = false;
            cardButton.classList.remove("is-saving");
        });
    }
}

async function refreshSingleTreatment(treatId, ownVote = null) {
    const filters = getTreatmentFilters();
    const params = new URLSearchParams();
    params.set("treat_id", String(treatId));

    const currentCity = getCurrentTreatmentCity();

    if (filters.onlyCurrentCity && currentCity !== "") {
        params.set("provider_city", currentCity);
    }

    if (filters.radiusKm > 0 && currentTreatmentUserLocation) {
        params.set("provider_lat", String(currentTreatmentUserLocation.lat));
        params.set("provider_lng", String(currentTreatmentUserLocation.lng));
        params.set("radius_km", String(filters.radiusKm));
    }

    if (currentTreatmentUserLocation) {
        params.set("include_map", "1");
        params.set("lat", String(currentTreatmentUserLocation.lat));
        params.set("lng", String(currentTreatmentUserLocation.lng));
    }

    const response = await fetch(`api/treatments_search.php?${params.toString()}`);

    if (!response.ok) {
        throw new Error("Einzelnes Treatment konnte nicht neu geladen werden.");
    }

    const data = await response.json();

    if (!data.ok || !Array.isArray(data.items) || data.items.length !== 1) {
        throw new Error("Unerwartetes API-Format beim Einzelladen.");
    }

    const updatedTreatment = {
        ...normalizeTreatment(data.items[0]),
        own_vote: ownVote
    };
    const index = currentTreatments.findIndex(function (treatment) {
        return Number(treatment.treat_id) === Number(treatId);
    });

    if (index === -1) {
        return;
    }

    currentTreatments[index] = updatedTreatment;

    selectedTreatmentsForCompare = selectedTreatmentsForCompare.map(function (treatment) {
        return Number(treatment.treat_id) === Number(treatId) ? updatedTreatment : treatment;
    });

    applyClientSideTreatmentSort();
    refreshTreatmentDisplay();
}

function getTreatmentTableCategoryField(treatment) {
    return document.getElementById("treatment-category-select")?.value && String(treatment.unterkategorie || "").trim() ? "unterkategorie" : "typ";
}

function buildTreatmentCategoryHtml(treatment, field = "typ") {
    const category = String(treatment[field] || "").trim();

    if (!category) {
        return `<span class="treatment-table-muted">—</span>`;
    }

    return `
        <div class="treatment-table-badge-row">
            <span class="treatment-table-badge">${escapeHtml(category).replace(/Nahrungsergänzungsmittel/g, "Nahrungs&shy;ergänzungsmittel")}</span>
        </div>
    `;
}

function buildTreatmentExperienceHtml(treatment, mode = "all") {
    return LCNExperience.html('treatment', treatment.treat_id, true);
}

function getSavedTreatmentResultsView() {
    try { return localStorage.getItem("lcn_result_view_preference") === "table" ? "table" : "cards"; }
    catch (_) { return "cards"; }
}

function buildTreatmentTableVoteButton(treatment, type, prefix, ratio, badgeClass) {
    const selected = treatment.own_vote === type;
    const labels = { pro: "Positive", neutral: "Neutrale", contra: "Negative" };
    return `<button type="button"
        class="treatment-table-experience-value treatment-table-vote-button ${badgeClass}${selected ? " is-selected" : ""}"
        data-treat-id="${escapeHtml(treatment.treat_id)}" data-treatment-name="${escapeHtml(treatment.behandlung || "Therapie")}"
        data-vote-type="${type}" aria-pressed="${selected}"
        aria-label="${labels[type]} Erfahrung: ${ratio} Prozent. Jetzt abstimmen">${prefix}${ratio}%</button>`;
}

function buildTreatmentProviderHtml(treatment) {
    const filters = getTreatmentFilters();
    const providerCount = Number(treatment.provider_count ?? 0);
    const matchingProviderCount = Number(treatment.matching_provider_count ?? 0);
    const unlocatedProviderCount = Number(treatment.unlocated_provider_count ?? 0);
    const hasSearchArea = (filters.onlyCurrentCity && getCurrentTreatmentCity() !== "")
        || filters.radiusKm > 0;
    const displaysWholeResultAsSearchArea = filters.sortKey === "matching_provider_count" && !hasSearchArea;

    if (providerCount <= 0) {
        return `<span class="treatment-provider-bubble treatment-provider-bubble-empty">0</span>`;
    }

    if (displaysWholeResultAsSearchArea) {
        return `<span class="treatment-provider-bubble" title="${providerCount} Behandler:innen im Suchgebiet, ${providerCount} Behandler:innen gesamt">${providerCount}/${providerCount}</span>`;
    }

    if (hasSearchArea) {
        if (filters.includeNoCoords && unlocatedProviderCount > 0) {
            return `<span class="treatment-provider-bubble" title="${matchingProviderCount} Behandler:innen im Suchgebiet, ${unlocatedProviderCount} ohne Koordinaten, ${providerCount} Behandler:innen gesamt">${matchingProviderCount}+?/${providerCount}</span>`;
        }
        return `<span class="treatment-provider-bubble" title="${matchingProviderCount} Behandler:innen im Suchgebiet, ${providerCount} Behandler:innen gesamt">${matchingProviderCount}/${providerCount}</span>`;
    }

    if (filters.mappedProvidersOnly) {
        const totalProviderCount = Number(treatment.total_provider_count ?? providerCount);
        return `<span class="treatment-provider-bubble" title="${providerCount} kartierte von ${totalProviderCount} Behandler:innen">${providerCount}</span>`;
    }

    return `<span class="treatment-provider-bubble">${providerCount}</span>`;
}

function initTreatmentMap() {
    const mapElement = document.getElementById("treatment-map");

    if (!mapElement) {
        return;
    }

    if (typeof L === "undefined") {
        console.error("Leaflet wurde nicht geladen.");
        updateTreatmentMapStatus("Die Karte konnte nicht geladen werden, weil Leaflet fehlt.");
        return;
    }

    window.LCNImages.configureLeaflet(L);
    treatmentMap = window.LCNMapViewport.createMap(mapElement, { viewKey: 'treatment-search' });
    treatmentUserLocationIcon = window.LCNMapViewport.originIcon();
}

function scheduleTreatmentMap(treatments, mapData, errorStatus) {
    const alreadyScheduled = pendingTreatmentMapRender !== null;
    pendingTreatmentMapRender = { treatments, mapData, errorStatus };
    if (alreadyScheduled) return;

    const mapElement = document.getElementById("treatment-map");
    if (!mapElement) return;

    const loadMap = () => {
        initTreatmentMap();
        if (!treatmentMap) return;

        const latest = pendingTreatmentMapRender;
        pendingTreatmentMapRender = null;
        renderTreatmentMap(latest.treatments, latest.mapData, latest.errorStatus);
    };

    if (typeof IntersectionObserver !== "function") {
        requestAnimationFrame(loadMap);
        return;
    }

    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        loadMap();
    });
    observer.observe(mapElement);
}

function bindTreatmentMapEvents() {
    const mapToggleButton = document.getElementById("treatment-map-toggle-button");
    const mapContent = document.getElementById("treatment-map-content");

    if (mapToggleButton && mapContent) {
        mapToggleButton.addEventListener("click", function () {
            const isCollapsed = mapContent.classList.toggle("is-collapsed");
            mapToggleButton.classList.toggle("is-collapsed", isCollapsed);
            mapToggleButton.setAttribute("aria-expanded", String(!isCollapsed));

            if (!isCollapsed && treatmentMap) {
                setTimeout(function () {
                    treatmentMap.invalidateSize();
                }, 50);
            }
        });
    }
}

async function applyTreatmentLocationFromInput(locationSuggestion = null) {
    const locationInput = document.getElementById("treatment-location-input");
    const query = locationInput ? String(locationInput.value || "").trim() : "";
    clearTimeout(treatmentLocationSuggestionTimer);
    treatmentLocationSuggestionController?.abort();
    hideTreatmentLocationSuggestions();

    if (query === "") {
        resetTreatmentLocation();
        return;
    }

    updateTreatmentLocationStatus("Kartenstandort wird gesucht ...");
    updateTreatmentMapStatus("Kartenstandort wird gesucht ...");

    try {
        const geocodedLocation = await geocodeTreatmentLocation(query, locationSuggestion);
        currentTreatmentUserLocation = geocodedLocation;

        if (locationInput) {
            locationInput.value = geocodedLocation.label;
        }

        saveTreatmentLocationPreference();
        updateTreatmentLocationClearButton();

        const cityText = geocodedLocation.city
            ? ` · Stadt: ${geocodedLocation.city}`
            : "";

        updateTreatmentLocationStatus(`Kartenstandort gesetzt: ${geocodedLocation.label}${cityText}`);
        updateTreatmentUserLocationMarker();
        updateTreatmentRadiusCircle();

        if (treatmentMap && !treatmentMap._lcnViewport) {
            treatmentMap.setView([geocodedLocation.lat, geocodedLocation.lng], currentTreatmentLocationMode === "city" ? 11 : 10);
        }

        await loadTreatmentResults();

    } catch (error) {
        console.error("Fehler beim Geocoding:", error);
        updateTreatmentLocationStatus("Kartenstandort konnte nicht gefunden werden.");
        updateTreatmentMapStatus("Kartenstandort konnte nicht gefunden werden.");
        alert("Der Kartenstandort konnte nicht gefunden werden.");
    }
}

function resetTreatmentLocation(shouldReload = true) {
    hideTreatmentLocationSuggestions();
    treatmentLocationSuggestionController?.abort();
    currentTreatmentUserLocation = null;
    window.LCNMapViewport.clearLocation();
    setInputValue("treatment-location-input", "");
    setInputValue("treatment-radius-input", "100");
    updateTreatmentLocationStatus("Kein Kartenstandort gesetzt.");
    clearTreatmentUserLocationMarker();
    clearTreatmentRadiusCircle();
    clearTreatmentProviderMarkers();

    const radiusEnabled = document.getElementById("treatment-radius-enabled-input");
    if (radiusEnabled) radiusEnabled.checked = false;
    setTreatmentLocationMode("radius");
    updateTreatmentLocationClearButton();

    if (treatmentMap && !treatmentMap._lcnViewport) {
        treatmentMap.setView([treatmentDefaultMapCenter.lat, treatmentDefaultMapCenter.lng], 6);
    }

    updateTreatmentMapStatus("Bitte Kartenstandort setzen, um die nächsten Standorte von Behandler:innen der gefundenen Therapien auf der Karte zu sehen.");

    if (shouldReload) {
        loadTreatmentResults();
    }
}

function setTreatmentLocationMode(mode, persistLocation = true) {
    currentTreatmentLocationMode = mode === "city" ? "city" : "radius";
    const radiusButton = document.getElementById("treatment-location-mode-radius-button");
    const cityButton = document.getElementById("treatment-location-mode-city-button");
    const radiusEnabledInput = document.getElementById("treatment-radius-enabled-input");

    if (radiusButton) {
        const active = currentTreatmentLocationMode === "radius";
        radiusButton.classList.toggle("is-active", active);
        radiusButton.setAttribute("aria-pressed", String(active));
    }

    if (cityButton) {
        const active = currentTreatmentLocationMode === "city";
        cityButton.classList.toggle("is-active", active);
        cityButton.setAttribute("aria-pressed", String(active));
    }

    if (radiusEnabledInput) {
        radiusEnabledInput.disabled = currentTreatmentLocationMode !== "radius";
    }

    updateTreatmentRadiusInputState();
    updateTreatmentUserLocationMarker();
    if (persistLocation) saveTreatmentLocationPreference();
}

function updateTreatmentRadiusInputState() {
    const enabledInput = document.getElementById("treatment-radius-enabled-input");
    const radiusInput = document.getElementById("treatment-radius-input");
    const includeNoCoordsInput = document.getElementById("treatment-include-no-coords-input");
    const mappedProvidersOnlyInput = document.getElementById("treatment-mapped-providers-only-input");
    const enabled = currentTreatmentLocationMode === "radius" && Boolean(enabledInput && enabledInput.checked);

    if (radiusInput) {
        radiusInput.disabled = !enabled;
        radiusInput.classList.toggle("is-disabled", !enabled);
    }
    if (includeNoCoordsInput) {
        const includeNoCoordsDisabled = !enabled || Boolean(mappedProvidersOnlyInput?.checked);
        includeNoCoordsInput.disabled = includeNoCoordsDisabled;
        if (includeNoCoordsDisabled) includeNoCoordsInput.checked = false;
    }
    updateTreatmentRadiusCircle();
    updateTreatmentSortAvailability();
}

function saveTreatmentLocationPreference() {
    if (!currentTreatmentUserLocation) return;
    localStorage.setItem(treatmentLocationStorageKey, JSON.stringify({ ...currentTreatmentUserLocation, mode: currentTreatmentLocationMode }));
    window.LCNMapViewport.saveLocation({
        location: currentTreatmentUserLocation.label,
        label: currentTreatmentUserLocation.label,
        city: currentTreatmentUserLocation.city || "",
        lat: currentTreatmentUserLocation.lat,
        lng: currentTreatmentUserLocation.lng
    });
}

async function restoreTreatmentLocationPreference() {
    try {
        const sharedRaw = localStorage.getItem(sharedLocationStorageKey);
        const treatmentRaw = localStorage.getItem(treatmentLocationStorageKey);
        let stored = sharedRaw ? JSON.parse(sharedRaw) : null;
        const treatmentPreference = treatmentRaw ? JSON.parse(treatmentRaw) : null;

        if (!stored && !localStorage.getItem(sharedLocationClearedStorageKey)
            && treatmentPreference && typeof treatmentPreference.label === "string") {
            stored = { ...treatmentPreference, location: treatmentPreference.label };
            localStorage.setItem(sharedLocationStorageKey, JSON.stringify(stored));
        }

        const storedLocation = String(stored?.location || stored?.label || "").trim();
        if (!stored || storedLocation === "") {
            currentTreatmentUserLocation = null;
            setInputValue("treatment-location-input", "");
            const radius = document.getElementById("treatment-radius-enabled-input");
            if (radius) radius.checked = false;
            clearTreatmentUserLocationMarker();
            clearTreatmentRadiusCircle();
            updateTreatmentRadiusInputState();
            updateTreatmentLocationStatus("Kein Kartenstandort gesetzt.");
            updateTreatmentLocationClearButton();
            return;
        }

        if (!hasValidCoordinates(stored.lat, stored.lng)) {
            stored = await geocodeTreatmentLocation(storedLocation);
            localStorage.setItem(sharedLocationStorageKey, JSON.stringify({
                ...stored,
                location: stored.label
            }));
        }

        currentTreatmentUserLocation = {
            lat: Number(stored.lat),
            lng: Number(stored.lng),
            label: String(stored.label || stored.location || "Gespeicherter Standort"),
            city: String(stored.city || "")
        };
        setTreatmentLocationMode(treatmentPreference?.mode || "radius", false);
        setInputValue("treatment-location-input", currentTreatmentUserLocation.label);
        updateTreatmentLocationStatus(`Gespeicherter Standort: ${currentTreatmentUserLocation.label}`);
        updateTreatmentUserLocationMarker();
        updateTreatmentLocationClearButton();
    } catch (error) {
        console.warn("Gespeicherter Therapiestandort konnte nicht geladen werden:", error);
        updateTreatmentLocationClearButton();
    }
}

function updateTreatmentLocationClearButton() {
    const button = document.getElementById("treatment-location-clear-button");
    if (button) button.classList.toggle("is-hidden", !document.getElementById("treatment-location-input")?.value.trim());
}

async function geocodeTreatmentLocation(query, suggestion = null) {
    let result = suggestion;
    if (!Number.isFinite(result?.lat) || !Number.isFinite(result?.lng) || (result.lat === 0 && result.lng === 0)) {
        const response = await fetch(`api/geocode_location.php?q=${encodeURIComponent(query)}`);
        if (!response.ok) throw new Error(`HTTP-Fehler beim Geocoding: ${response.status}`);
        const data = await response.json();
        if (!data.ok) throw new Error(data.message || "Standort konnte nicht gefunden werden.");
        result = data.result;
    }

    return {
        lat: Number(result.lat),
        lng: Number(result.lng),
        label: result.formatted || query,
        city: result.city || ""
    };
}

function getTreatmentMapDataForCurrentView(treatments) {
    if (!showOnlyTreatmentCompareSelection) {
        return currentTreatmentMapData;
    }

    const expectedKey = buildTreatmentCompareMapKey(treatments);

    if (
        currentTreatmentCompareMapData
        && currentTreatmentCompareMapKey === expectedKey
    ) {
        return currentTreatmentCompareMapData;
    }

    return null;
}

function buildTreatmentCompareMapKey(treatments) {
    const filters = getTreatmentFilters();

    const treatmentIds = (treatments || [])
        .map(function (treatment) {
            return Number(treatment.treat_id || 0);
        })
        .filter(function (treatId) {
            return treatId > 0;
        })
        .sort(function (a, b) {
            return a - b;
        })
        .join(",");

    const locationKey = currentTreatmentUserLocation
        ? `${currentTreatmentUserLocation.lat},${currentTreatmentUserLocation.lng},${getCurrentTreatmentCity()}`
        : "no-location";

    return [
        treatmentIds,
        locationKey,
        filters.onlyCurrentCity ? "city:1" : "city:0",
        `radius:${filters.radiusKm}`
    ].join("|");
}

async function refreshTreatmentCompareMapDataIfNeeded(treatments) {
    if (!showOnlyTreatmentCompareSelection) {
        return;
    }

    if (!currentTreatmentUserLocation) {
        return;
    }

    if (!treatments || treatments.length === 0) {
        currentTreatmentCompareMapData = null;
        currentTreatmentCompareMapKey = "";
        return;
    }

    const requestedKey = buildTreatmentCompareMapKey(treatments);

    if (
        currentTreatmentCompareMapData
        && currentTreatmentCompareMapKey === requestedKey
    ) {
        return;
    }

    try {
        const response = await fetch(buildTreatmentCompareMapUrl(treatments));

        if (!response.ok) {
            throw new Error("Vergleichs-Kartendaten konnten nicht geladen werden.");
        }

        const data = await response.json();

        if (!data.ok) {
            throw new Error("Unerwartetes API-Format für Vergleichs-Kartendaten.");
        }

        if (!showOnlyTreatmentCompareSelection) {
            return;
        }

        if (buildTreatmentCompareMapKey(getDisplayedTreatments()) !== requestedKey) {
            return;
        }

        currentTreatmentCompareMapData = data.map && typeof data.map === "object"
            ? data.map
            : null;

        currentTreatmentCompareMapKey = requestedKey;

        renderTreatmentMap(getDisplayedTreatments(), currentTreatmentCompareMapData);

    } catch (error) {
        console.warn("Vergleichs-Kartendaten konnten nicht aktualisiert werden:", error);
    }
}

function buildTreatmentCompareMapUrl(treatments) {
    const filters = getTreatmentFilters();
    const params = new URLSearchParams();

    const treatmentIds = (treatments || [])
        .map(function (treatment) {
            return Number(treatment.treat_id || 0);
        })
        .filter(function (treatId) {
            return treatId > 0;
        });

    params.set("treat_ids", treatmentIds.length > 0 ? treatmentIds.join(",") : "0");

    const currentCity = getCurrentTreatmentCity();

    if (filters.onlyCurrentCity && currentCity !== "") {
        params.set("provider_city", currentCity);
    }

    if (filters.radiusKm > 0 && currentTreatmentUserLocation) {
        params.set("provider_lat", String(currentTreatmentUserLocation.lat));
        params.set("provider_lng", String(currentTreatmentUserLocation.lng));
        params.set("radius_km", String(filters.radiusKm));
    }

    params.set("min_positive", "0");
    params.set("min_healing", "0");
    params.set("max_negative", "100");
    params.set("min_provider", "0");
    params.set("only_with_provider", "0");
    params.set("sort", "name");
    params.set("direction", "asc");

    params.set("include_map", "1");
    params.set("lat", String(currentTreatmentUserLocation.lat));
    params.set("lng", String(currentTreatmentUserLocation.lng));

    return `api/treatments_search.php?${params.toString()}`;
}

function filterTreatmentMapDataForTreatments(mapData, treatments) {
    if (!mapData || typeof mapData !== "object") {
        return null;
    }

    const treatmentIds = new Set(
        (treatments || [])
            .map(function (treatment) {
                return Number(treatment.treat_id || 0);
            })
            .filter(function (treatId) {
                return treatId > 0;
            })
    );

    if (treatmentIds.size === 0) {
        return {
            ...mapData,
            providers: [],
            legend: []
        };
    }

    const filteredProviders = Array.isArray(mapData.providers)
        ? mapData.providers.filter(function (provider) {
            return treatmentIds.has(Number(provider.treat_id || 0));
        })
        : [];

    const filteredLegend = Array.isArray(mapData.legend)
        ? mapData.legend.filter(function (item) {
            return treatmentIds.has(Number(item.treat_id || 0));
        })
        : [];

    return {
        ...mapData,
        providers: filteredProviders,
        legend: filteredLegend
    };
}

function renderTreatmentMap(treatments, mapData, errorStatus) {
    if (!treatmentMap) {
        if (errorStatus) updateTreatmentMapStatus(errorStatus);
        scheduleTreatmentMap(treatments, mapData, errorStatus);
        return;
    }

    clearTreatmentProviderMarkers();
    updateTreatmentUserLocationMarker();
    updateTreatmentRadiusCircle();
    clearTreatmentMapLegend();

    const displayedTreatments = treatments || [];
    const rawMapData = mapData && typeof mapData === "object" ? mapData : currentTreatmentMapData;
    const activeMapData = filterTreatmentMapDataForTreatments(rawMapData, displayedTreatments);

    const useAllMatchingProviders = activeMapData
        && activeMapData.mode === "all_matching_providers"
        && Array.isArray(activeMapData.providers);

    const groups = useAllMatchingProviders
        ? groupAllMatchingProvidersByLocation(activeMapData.providers, displayedTreatments)
        : groupTreatmentsByNearestProviderLocation(displayedTreatments);

    const groupValues = Array.from(groups.values());

    if (groupValues.length === 0) {
        updateTreatmentMapStatus(errorStatus || "Für die aktuell angezeigten Therapien gibt es keine koordinierten Standorte von Behandler:innen.");
        return;
    }

    treatmentMarkerGroup = L.featureGroup();

	groupValues.forEach(function (group) {
		const treatmentCountAtLocation = group.treatmentIds instanceof Set
			? group.treatmentIds.size
			: 1;

		const markerOptions = useAllMatchingProviders
			? { icon: createTreatmentColorMarkerIcon(group.colorIndex, treatmentCountAtLocation) }
			: {};

		const marker = L.marker([group.lat, group.lng], markerOptions);
        window.LCNOnline?.track(marker,group.providers?group.providers.map(p=>p.provider.dr_id):group.treatments.map(t=>t.nearest_provider?.dr_id));

		marker.bindPopup(() =>
			useAllMatchingProviders
				? buildAllMatchingProvidersPopupHtml(group)
				: buildTreatmentMapPopupHtml(group)
		);

        const treatmentsAtMarker = useAllMatchingProviders
            ? displayedTreatments.filter(treatment => group.treatmentIds.has(Number(treatment.treat_id)))
            : group.treatments;
        window.LCNMapViewport.bindResultSelection(marker,
            document.getElementById('treatment-table-results-section')?.parentElement,
            () => treatmentsAtMarker.map(treatment => ({
                name: treatment.behandlung,
                href: treatmentDetailUrl(treatment),
                render: () => buildTreatmentCardHtml(treatment, displayedTreatments.indexOf(treatment))
            })), { cards: '#treatment-card-results', card: '.treatment-card', panelClass: 'treatment-card-grid', above: '[aria-controls="treatment-table-content"]' });

		treatmentMarkerGroup.addLayer(marker);
	});

    treatmentMarkerGroup.addTo(treatmentMap);

    const bounds = L.latLngBounds([]);
    if (currentTreatmentUserLocation) bounds.extend([currentTreatmentUserLocation.lat, currentTreatmentUserLocation.lng]);

    groupValues.forEach(function (group) {
        bounds.extend([group.lat, group.lng]);
    });

    if (treatmentRadiusCircle) {
        bounds.extend(treatmentRadiusCircle.getBounds());
    }

    if (treatmentMap._lcnViewport) treatmentMap._lcnViewport.apply();
    else if (bounds.isValid()) treatmentMap.fitBounds(bounds, { padding: [34, 34], maxZoom: 10 });

    const filters = getTreatmentFilters();
    const cityPart = filters.onlyCurrentCity && getCurrentTreatmentCity()
        ? ` in deiner Stadt „${getCurrentTreatmentCity()}“`
        : "";
    const radiusPart = filters.radiusKm > 0
        ? ` im Radius von ${filters.radiusKm} km`
        : "";
    const viewPart = showOnlyTreatmentCompareSelection
        ? " in der Vergleichsansicht"
        : "";

    if (useAllMatchingProviders) {
        renderTreatmentMapLegend([], displayedTreatments);

        const providerCount = groupValues.reduce(function (sum, group) {
            return sum + group.providers.length;
        }, 0);

        const treatmentCount = countUniqueTreatmentsInProviderGroups(groupValues);

        updateTreatmentMapStatus(
            `${providerCount} Standorte von Behandler:innen für ${treatmentCount} Therapien${viewPart}${cityPart}${radiusPart} auf der Karte. Farben zeigen die Therapie-Zuordnung.`
        );
        return;
    }

    const treatmentCountOnMap = groupValues.reduce(function (sum, group) {
        return sum + group.treatments.length;
    }, 0);

    updateTreatmentMapStatus(
        `${treatmentCountOnMap} Therapien${viewPart}${cityPart}${radiusPart} mit nächstem Standort von Behandler:innen auf der Karte. Mehrere Therapien am selben Standort werden in einem Popup gebündelt.`
    );
}

function groupTreatmentsByNearestProviderLocation(treatments) {
    const groups = new Map();

    treatments.forEach(function (treatment) {
        const provider = treatment.nearest_provider;

        if (!provider || !hasValidCoordinates(provider.loc_lat, provider.loc_lng)) {
            return;
        }

        const lat = Number(provider.loc_lat);
        const lng = Number(provider.loc_lng);
        const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;

        if (!groups.has(key)) {
            groups.set(key, {
                lat,
                lng,
                provider,
                treatments: []
            });
        }

        groups.get(key).treatments.push(treatment);
    });

    return groups;
}

function groupAllMatchingProvidersByLocation(providers, treatments) {
    const groups = new Map();
    const treatmentById = new Map();
    const colorIndexByTreatId = buildTreatmentColorIndexMap(treatments);

    treatments.forEach(function (treatment) {
        const treatId = Number(treatment.treat_id || 0);

        if (treatId > 0) {
            treatmentById.set(treatId, treatment);
        }
    });

    providers.forEach(function (provider) {
        if (!provider || !hasValidCoordinates(provider.loc_lat, provider.loc_lng)) {
            return;
        }

        const treatId = Number(provider.treat_id || 0);

        if (!treatmentById.has(treatId)) {
            return;
        }

        const lat = Number(provider.loc_lat);
        const lng = Number(provider.loc_lng);
        const drId = Number(provider.dr_id || 0);
        const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
        const colorIndex = colorIndexByTreatId.has(treatId)
            ? colorIndexByTreatId.get(treatId)
            : 0;

        if (!groups.has(key)) {
            groups.set(key, {
                lat,
                lng,
                colorIndex,
                providers: [],
                providerMap: new Map(),
                treatmentIds: new Set()
            });
        }

        const group = groups.get(key);
        group.colorIndex = Math.min(group.colorIndex, colorIndex);
        group.treatmentIds.add(treatId);

        if (!group.providerMap.has(drId)) {
            const providerEntry = {
                provider,
                treatments: []
            };

            group.providerMap.set(drId, providerEntry);
            group.providers.push(providerEntry);
        }

        const treatment = treatmentById.get(treatId);

        group.providerMap.get(drId).treatments.push({
            treat_id: treatId,
            behandlung: treatment.behandlung || provider.treatment_name || "Unbekannte Therapie",
            distance_km: provider.distance_km ?? null,
            color_index: colorIndex
        });
    });

    groups.forEach(function (group) {
        delete group.providerMap;
    });

    return groups;
}

function buildTreatmentColorIndexMap(treatments) {
    const colorIndexByTreatId = new Map();

    (treatments || []).slice(0, 5).forEach(function (treatment, index) {
        const treatId = Number(treatment.treat_id || 0);

        if (treatId > 0 && !colorIndexByTreatId.has(treatId)) {
            colorIndexByTreatId.set(treatId, index);
        }
    });

    return colorIndexByTreatId;
}

function countUniqueTreatmentsInProviderGroups(groups) {
    const ids = new Set();

    groups.forEach(function (group) {
        group.treatmentIds.forEach(function (treatId) {
            if (treatId > 0) {
                ids.add(treatId);
            }
        });
    });

    return ids.size;
}

function createTreatmentColorMarkerIcon(colorIndex, treatmentCountAtLocation = 1) {
    const safeIndex = Number.isFinite(Number(colorIndex)) ? Number(colorIndex) : 0;
    const color = treatmentMapMarkerColors[Math.abs(safeIndex) % treatmentMapMarkerColors.length];
    const count = Number(treatmentCountAtLocation || 1);
    const label = count > 1 ? String(count) : "";

    return L.divIcon({
        className: "treatment-colored-marker-wrapper",
        html: `<span class="treatment-colored-marker" style="background:${escapeHtml(color)}">${escapeHtml(label)}</span>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -13]
    });
}

function buildTreatmentMapPopupHtml(group) {
    const provider = group.provider;
    const providerName = escapeHtml(provider.dr_display_name || "Behandler:innen");
    const address = buildProviderAddressText(provider);
    const treatments = group.treatments.slice().sort(function (a, b) {
        return String(a.behandlung || "").localeCompare(String(b.behandlung || ""), "de");
    });

    const visibleTreatments = treatments.slice(0, 4);
    const hiddenCount = Math.max(0, treatments.length - visibleTreatments.length);

    const treatmentListHtml = visibleTreatments.map(function (treatment) {
        const distance = treatment.nearest_provider_distance_km === null
            ? ""
            : ` <span class="treatment-map-popup-muted">(${escapeHtml(formatDistanceKm(treatment.nearest_provider_distance_km))})</span>`;

        return `
            <li>
                <a href="${treatmentDetailUrl(treatment)}">
                    ${escapeHtml(treatment.behandlung || "Unbekannte Therapie")}
                </a>${distance}
            </li>
        `;
    }).join("");

    const moreHtml = hiddenCount > 0
        ? `<li class="treatment-map-popup-muted">+ ${hiddenCount} weitere Therapien an diesem Standort</li>`
        : "";

    const doctorLink = provider.dr_id
        ? `<a href="arzt_detail.html?id=${encodeURIComponent(provider.dr_id)}">Behandler:innen-Steckbrief öffnen</a>`
        : "";

    return `
        <div class="treatment-map-popup">
            <strong>${providerName}</strong>
            ${address ? `<div class="treatment-map-popup-muted">${escapeHtml(address)}</div>` : ""}
            <ul>
                ${treatmentListHtml}
                ${moreHtml}
            </ul>
            <div class="treatment-map-popup-actions">
                ${doctorLink}
            </div>
        </div>
    `;
}

function buildAllMatchingProvidersPopupHtml(group) {
    const visibleProviders = group.providers.slice(0, 3);
    const hiddenProviderCount = Math.max(0, group.providers.length - visibleProviders.length);
    const providerBlocksHtml = visibleProviders.map(function (providerEntry) {
        const provider = providerEntry.provider;
        const providerName = escapeHtml(provider.dr_display_name || "Behandler:innen");
        const address = buildProviderAddressText(provider);
        const doctorLink = provider.dr_id
            ? `<a href="arzt_detail.html?id=${encodeURIComponent(provider.dr_id)}">Behandler:innen-Steckbrief öffnen</a>`
            : "";

        const uniqueTreatments = dedupeProviderTreatments(providerEntry.treatments);
        const treatmentListHtml = uniqueTreatments.slice(0, 4).map(function (treatment) {
            const color = treatmentMapMarkerColors[Math.abs(Number(treatment.color_index || 0)) % treatmentMapMarkerColors.length];
            const distance = treatment.distance_km === null || treatment.distance_km === undefined
                ? ""
                : ` <span class="treatment-map-popup-muted">(${escapeHtml(formatDistanceKm(treatment.distance_km))})</span>`;

            return `
                <li>
                    <span class="treatment-map-popup-color-dot" style="background:${escapeHtml(color)}"></span>
                    <a href="${treatmentDetailUrl(treatment)}">
                        ${escapeHtml(treatment.behandlung || "Unbekannte Therapie")}
                    </a>${distance}
                </li>
            `;
        }).join("");

        return `
            <div class="treatment-map-popup-provider-block">
                <strong>${providerName}</strong>
                ${address ? `<div class="treatment-map-popup-muted">${escapeHtml(address)}</div>` : ""}
                <ul>
                    ${treatmentListHtml}
                </ul>
                <div class="treatment-map-popup-actions">
                    ${doctorLink}
                </div>
            </div>
        `;
    }).join("<hr>");

    const moreProvidersHtml = hiddenProviderCount > 0
        ? `<div class="treatment-map-popup-muted">+ ${hiddenProviderCount} weitere Behandler:innen an diesem Standort</div>`
        : "";

    return `
        <div class="treatment-map-popup treatment-map-popup-wide">
            ${providerBlocksHtml}
            ${moreProvidersHtml}
        </div>
    `;
}

function dedupeProviderTreatments(treatments) {
    const byTreatId = new Map();

    treatments.forEach(function (treatment) {
        const treatId = Number(treatment.treat_id || 0);

        if (treatId > 0 && !byTreatId.has(treatId)) {
            byTreatId.set(treatId, treatment);
        }
    });

    return Array.from(byTreatId.values()).sort(function (a, b) {
        return String(a.behandlung || "").localeCompare(String(b.behandlung || ""), "de");
    });
}

function renderTreatmentMapLegend(legend, treatments) {
    clearTreatmentMapLegend();

    const mapContent = document.getElementById("treatment-map-content");

    if (!mapContent) {
        return;
    }

    const legendItems = buildTreatmentLegendItems(legend, treatments);

    if (legendItems.length === 0) {
        return;
    }

    const legendElement = document.createElement("div");
    legendElement.id = "treatment-map-legend";
    legendElement.className = "treatment-map-legend";

    legendElement.innerHTML = `
		<div class="treatment-map-legend-title">Farblegende</div>
		<div class="treatment-map-legend-hint">
			Zahl im Marker = Anzahl unterschiedlicher angezeigter Therapien an diesem Standort.
		</div>
		<div class="treatment-map-legend-list">
			${legendItems.map(function (item) {
				const color = treatmentMapMarkerColors[Math.abs(Number(item.color_index || 0)) % treatmentMapMarkerColors.length];

				return `
					<div class="treatment-map-legend-item">
						<span class="treatment-map-legend-dot" style="background:${escapeHtml(color)}"></span>
						<span>${escapeHtml(item.treatment_name || "Unbekannte Therapie")}</span>
					</div>
				`;
			}).join("")}
		</div>
	`;

    mapContent.appendChild(legendElement);
}

function buildTreatmentLegendItems(legend, treatments) {
    const treatmentIds = new Set(
        (treatments || [])
            .map(function (treatment) {
                return Number(treatment.treat_id || 0);
            })
            .filter(function (treatId) {
                return treatId > 0;
            })
    );

    if (Array.isArray(legend) && legend.length > 0) {
        return legend
            .filter(function (item) {
                return treatmentIds.has(Number(item.treat_id || 0));
            })
            .slice(0, 5)
            .map(function (item, index) {
                return {
                    treat_id: Number(item.treat_id || 0),
                    treatment_name: item.treatment_name || "",
                    color_index: Number.isFinite(Number(item.color_index)) ? Number(item.color_index) : index
                };
            });
    }

    return (treatments || []).slice(0, 5).map(function (treatment, index) {
        return {
            treat_id: Number(treatment.treat_id || 0),
            treatment_name: treatment.behandlung || "",
            color_index: index
        };
    });
}

function clearTreatmentMapLegend() {
    const existingLegend = document.getElementById("treatment-map-legend");

    if (existingLegend) {
        existingLegend.remove();
    }
}

function buildProviderAddressText(provider) {
    const street = [provider.loc_street, provider.loc_housenumber]
        .filter(Boolean)
        .join(" ")
        .trim();

    const city = [provider.loc_plz, provider.loc_city]
        .filter(Boolean)
        .join(" ")
        .trim();

    return [street, city].filter(Boolean).join(", ");
}


function updateTreatmentUserLocationMarker() {
    if (!treatmentMap) {
        return;
    }

    clearTreatmentUserLocationMarker();

    if (!currentTreatmentUserLocation) {
        return;
    }

    treatmentUserLocationMarker = L.marker([currentTreatmentUserLocation.lat, currentTreatmentUserLocation.lng], {
        icon: treatmentUserLocationIcon,
        lcnOwnLocation: true,
        zIndexOffset: 1000
    })
        .addTo(treatmentMap)
        .bindPopup(`<strong>Standort</strong><br>${escapeHtml(currentTreatmentUserLocation.label)}`);
}

function updateTreatmentRadiusCircle() {
    if (!treatmentMap) {
        return;
    }

    clearTreatmentRadiusCircle();

    if (!currentTreatmentUserLocation) {
        return;
    }

    const filters = getTreatmentFilters();

    if (filters.radiusKm <= 0) {
        return;
    }

    treatmentRadiusCircle = L.circle([currentTreatmentUserLocation.lat, currentTreatmentUserLocation.lng], {
        radius: filters.radiusKm * 1000,
        color: "#3388ff",
        weight: 2,
        opacity: 0.9,
        fillColor: "#3388ff",
        fillOpacity: 0.10,
        interactive: false
    }).addTo(treatmentMap);
}

function clearTreatmentUserLocationMarker() {
    if (treatmentMap && treatmentUserLocationMarker) {
        treatmentMap.removeLayer(treatmentUserLocationMarker);
    }

    treatmentUserLocationMarker = null;
}

function clearTreatmentRadiusCircle() {
    if (treatmentMap && treatmentRadiusCircle) {
        treatmentMap.removeLayer(treatmentRadiusCircle);
    }

    treatmentRadiusCircle = null;
}

function clearTreatmentProviderMarkers() {
    if (treatmentMap && treatmentMarkerGroup) {
        treatmentMap.removeLayer(treatmentMarkerGroup);
    }

    treatmentMarkerGroup = null;
}

function updateTreatmentMapStatus(message) {
    const statusElement = document.getElementById("treatment-map-status");
    const mapContent = document.getElementById("treatment-map-content");
    const messageText = String(message || "");

    if (statusElement) {
        statusElement.textContent = messageText;
    }

    if (mapContent) {
        mapContent.classList.toggle(
            "is-location-required",
            messageText.startsWith("Bitte Kartenstandort setzen")
        );
    }
}

function updateTreatmentLocationStatus(message) {
    const statusElement = document.getElementById("treatment-location-status");

    if (statusElement) {
        statusElement.textContent = message;
    }
}

function getCurrentTreatmentCity() {
    if (!currentTreatmentUserLocation || !currentTreatmentUserLocation.city) {
        return "";
    }

    return String(currentTreatmentUserLocation.city).trim();
}

function hasValidCoordinates(lat, lng) {
    const latNumber = Number(lat);
    const lngNumber = Number(lng);

    if (Number.isNaN(latNumber) || Number.isNaN(lngNumber)) {
        return false;
    }

    return latNumber >= -90 && latNumber <= 90 && lngNumber >= -180 && lngNumber <= 180;
}

function formatDistanceKm(distanceKm) {
    const distance = Number(distanceKm);

    if (Number.isNaN(distance)) {
        return "—";
    }

    if (distance < 10) {
        return `${distance.toFixed(1).replace(".", ",")} km`;
    }

    return `${Math.round(distance)} km`;
}

function updateTreatmentResultsCount(filteredCount, totalCount) {
    const countElement = document.getElementById("treatment-results-count");

    if (!countElement) {
        return;
    }

    const filters = getTreatmentFilters();
    const currentCity = getCurrentTreatmentCity();

    const citySuffix = filters.onlyCurrentCity && currentCity
        ? ` · nur in meiner Stadt: ${currentCity}`
        : "";

	const radiusSuffix = filters.radiusKm > 0
		? ` · Radius: ${filters.radiusKm} km`
		: "";

    if (showOnlyTreatmentCompareSelection) {
        countElement.textContent = `${selectedTreatmentsForCompare.length} Therapien in der Vergleichsansicht${citySuffix}${radiusSuffix}`;
        return;
    }

    if (filteredCount === totalCount) { 
        if (filteredCount === 1) {
            countElement.textContent = `1 Therapie gefunden${citySuffix}${radiusSuffix}`;
            return;
        }

        countElement.textContent = `${filteredCount} Therapien gefunden${citySuffix}${radiusSuffix}`;
        return;
    }

    countElement.textContent = `${filteredCount} von ${totalCount} Therapien gefunden${citySuffix}${radiusSuffix}`;
}

function clampNumber(value, min, max) {
    const number = Number(value);

    if (Number.isNaN(number)) {
        return min;
    }

    return Math.min(max, Math.max(min, number));
}

function escapeHtml(value) {
    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function escapeHtmlAttribute(value) {
    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

window.addEventListener('lcn-dummy-change', () => loadTreatmentResults());
window.addEventListener('storage', event => { if (event.key === 'lcn_dummy_data_enabled' || event.key === null) loadTreatmentResults(); });

let treatmentLocationSyncTimer;
window.addEventListener('storage', event => {
    if (event.key !== null && ![sharedLocationStorageKey, sharedLocationClearedStorageKey].includes(event.key)) return;
    clearTimeout(treatmentLocationSyncTimer);
    treatmentLocationSyncTimer = setTimeout(async () => {
        await restoreTreatmentLocationPreference();
        await loadTreatmentResults();
    }, 30);
});
