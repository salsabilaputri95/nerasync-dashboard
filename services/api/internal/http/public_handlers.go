package http

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/xuri/excelize/v2"

	"nerasync-dashboard/services/api/internal/domain"
)

const (
	publicCacheControlHeader = "public, max-age=60, s-maxage=600, stale-while-revalidate=86400"
	exportCacheControlHeader = "public, max-age=60, s-maxage=300"
	defaultObsLimit          = 500
	maxObsLimit              = 5000
)

// PublicDataset adalah proyeksi publik (whitelist DTO) untuk satu dataset aktif.
type PublicDataset struct {
	Slug                 string                      `json:"slug"`
	Title                string                      `json:"title"`
	Description          string                      `json:"description"`
	Category             string                      `json:"category"`
	Unit                 string                      `json:"unit"`
	SourceNote           string                      `json:"source_note"`
	ClassificationScheme domain.ClassificationScheme `json:"classification_scheme"`
	Visibility           string                      `json:"-"`
	VersionStatus        string                      `json:"-"`
	ActiveVersionID      string                      `json:"active_version_id"`
	VersionNumber        int                         `json:"version_number"`
	Checksum             string                      `json:"checksum"`
	PublishAt            time.Time                   `json:"publish_at"`
	UpdatedAt            time.Time                   `json:"updated_at"`
}

// PublicClassification merepresentasikan metadata klasifikasi publik.
type PublicClassification struct {
	Scheme     domain.ClassificationScheme `json:"scheme"`
	Code       string                      `json:"code"`
	ParentCode string                      `json:"parent_code,omitempty"`
	Name       string                      `json:"name"`
	SortOrder  int                         `json:"sort_order"`
	IsTotal    bool                        `json:"is_total"`
}

// PublicGlossaryTerm merepresentasikan istilah glosarium publik.
type PublicGlossaryTerm struct {
	Slug        string `json:"slug"`
	Term        string `json:"term"`
	Definition  string `json:"definition"`
	Formula     string `json:"formula,omitempty"`
	Category    string `json:"category"`
	IsPublished bool   `json:"-"`
}

// PublicObservationQuery menyimpan filter kueri observasi publik.
type PublicObservationQuery struct {
	RegionCode         string
	PriceBasis         string
	Measure            string
	ClassificationCode string
	Year               *int
	Quarter            *int
	Limit              int
	Offset             int
}

// PublicReaderStore adalah kontrak read-only murni untuk PEP-1 (sinergi_public_reader).
// Kontrak ini sengaja tidak memiliki satu pun metode mutasi/tulis.
type PublicReaderStore interface {
	ListPublicDatasets(ctx context.Context) ([]PublicDataset, error)
	GetPublicDatasetBySlug(ctx context.Context, slug string) (*PublicDataset, bool, error)
	ListPublicObservations(ctx context.Context, slug string, versionID string) ([]domain.Observation, error)
	ListPublicClassifications(ctx context.Context, scheme domain.ClassificationScheme) ([]PublicClassification, error)
	ListPublicGlossary(ctx context.Context) ([]PublicGlossaryTerm, error)
}

// PublicSummaryResponse adalah respons untuk GET /api/v1/public/summary.
type PublicSummaryResponse struct {
	TotalDatasets int                 `json:"total_datasets"`
	Datasets      []PublicDataset     `json:"datasets"`
	LatestPeriods map[string][]string `json:"latest_periods"`
	GeneratedAt   time.Time           `json:"generated_at"`
}

// PublicBundleResponse adalah respons gabungan untuk GET /api/v1/public/datasets/{slug}/bundle.
type PublicBundleResponse struct {
	Dataset          PublicDataset          `json:"dataset"`
	AvailablePeriods []domain.Period        `json:"available_periods"`
	Classifications  []PublicClassification `json:"classifications"`
	Observations     []domain.Observation   `json:"observations"`
}

// PublicObservationsResponse adalah respons berpaginasi untuk observasi publik.
type PublicObservationsResponse struct {
	Slug             string               `json:"slug"`
	ActiveVersionID  string               `json:"active_version_id"`
	Total            int                  `json:"total"`
	Limit            int                  `json:"limit"`
	Offset           int                  `json:"offset"`
	AvailablePeriods []domain.Period      `json:"available_periods"`
	Items            []domain.Observation `json:"items"`
}

// PublicSearchResponse adalah respons pencarian publik lintas dataset dan glosarium.
type PublicSearchResponse struct {
	Query    string               `json:"query"`
	Datasets []PublicDataset      `json:"datasets"`
	Glossary []PublicGlossaryTerm `json:"glossary"`
}

type publicHandlers struct {
	store PublicReaderStore
	cache *PublicCache
	now   func() time.Time
}

func newPublicHandlers(store PublicReaderStore, cache *PublicCache, now func() time.Time) *publicHandlers {
	if now == nil {
		now = time.Now
	}
	return &publicHandlers{
		store: store,
		cache: cache,
		now:   now,
	}
}

// isPubliclyVisible menegakkan aturan defense-in-depth PEP-1:
// hanya visibility=='public' dan status PUBLISHED/SCHEDULED dengan publish_at <= now.
func isPubliclyVisible(ds PublicDataset, now time.Time) bool {
	if strings.ToLower(strings.TrimSpace(ds.Visibility)) != "public" {
		return false
	}
	switch strings.ToUpper(strings.TrimSpace(ds.VersionStatus)) {
	case "PUBLISHED", "SCHEDULED":
		if ds.PublishAt.IsZero() {
			return false
		}
		return !ds.PublishAt.After(now.UTC())
	default:
		return false
	}
}

func writeUniformNotFound(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	WriteProblemJSON(
		w,
		r,
		http.StatusNotFound,
		"RESOURCE_NOT_FOUND",
		"Resource tidak ditemukan atau belum tersedia untuk publik.",
		reqID,
	)
}

func writePublicStoreError(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	WriteProblemJSON(
		w,
		r,
		http.StatusServiceUnavailable,
		"SERVICE_UNAVAILABLE",
		"Layanan data publik sementara tidak tersedia.",
		reqID,
	)
}

func (h *publicHandlers) resolveVisibleDataset(ctx context.Context, slug string) (*PublicDataset, bool, error) {
	if h.store == nil {
		return nil, false, nil
	}
	ds, found, err := h.store.GetPublicDatasetBySlug(ctx, slug)
	if err != nil {
		return nil, false, err
	}
	if !found || ds == nil {
		return nil, false, nil
	}
	if !isPubliclyVisible(*ds, h.now().UTC()) {
		return nil, false, nil
	}
	return ds, true, nil
}

func (h *publicHandlers) handleSummary(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		WriteJSON(w, http.StatusOK, PublicSummaryResponse{
			TotalDatasets: 0,
			Datasets:      []PublicDataset{},
			LatestPeriods: map[string][]string{},
			GeneratedAt:   h.now().UTC(),
		})
		return
	}

	all, err := h.store.ListPublicDatasets(r.Context())
	if err != nil {
		writePublicStoreError(w, r)
		return
	}

	now := h.now().UTC()
	visible := make([]PublicDataset, 0, len(all))
	latestPeriods := make(map[string][]string)

	for _, ds := range all {
		if !isPubliclyVisible(ds, now) {
			continue
		}
		visible = append(visible, ds)
		obs, obsErr := h.store.ListPublicObservations(r.Context(), ds.Slug, ds.ActiveVersionID)
		if obsErr == nil {
			periods := domain.AvailablePeriods(obs)
			labels := make([]string, 0, len(periods))
			for _, p := range periods {
				labels = append(labels, p.Label())
			}
			latestPeriods[ds.Slug] = labels
		}
	}

	w.Header().Set("Cache-Control", publicCacheControlHeader)
	WriteJSON(w, http.StatusOK, PublicSummaryResponse{
		TotalDatasets: len(visible),
		Datasets:      visible,
		LatestPeriods: latestPeriods,
		GeneratedAt:   now,
	})
}

func (h *publicHandlers) handleListDatasets(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		w.Header().Set("Cache-Control", publicCacheControlHeader)
		WriteJSON(w, http.StatusOK, map[string]any{"items": []PublicDataset{}, "total": 0})
		return
	}

	all, err := h.store.ListPublicDatasets(r.Context())
	if err != nil {
		writePublicStoreError(w, r)
		return
	}

	categoryFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("category")))
	queryFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	now := h.now().UTC()

	items := make([]PublicDataset, 0, len(all))
	for _, ds := range all {
		if !isPubliclyVisible(ds, now) {
			continue
		}
		if categoryFilter != "" && strings.ToLower(ds.Category) != categoryFilter {
			continue
		}
		if queryFilter != "" &&
			!strings.Contains(strings.ToLower(ds.Title), queryFilter) &&
			!strings.Contains(strings.ToLower(ds.Description), queryFilter) &&
			!strings.Contains(strings.ToLower(ds.Slug), queryFilter) {
			continue
		}
		items = append(items, ds)
	}

	w.Header().Set("Cache-Control", publicCacheControlHeader)
	WriteJSON(w, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func (h *publicHandlers) handleGetDataset(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	ds, ok, err := h.resolveVisibleDataset(r.Context(), slug)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	if !ok {
		writeUniformNotFound(w, r)
		return
	}

	etag := buildDatasetETag(*ds)
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", publicCacheControlHeader)
	if matchesIfNoneMatch(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}

	WriteJSON(w, http.StatusOK, ds)
}

func (h *publicHandlers) handleGetBundle(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	ds, ok, err := h.resolveVisibleDataset(r.Context(), slug)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	if !ok {
		writeUniformNotFound(w, r)
		return
	}

	etag := buildDatasetETag(*ds)
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", publicCacheControlHeader)

	if matchesIfNoneMatch(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}

	cacheKey := fmt.Sprintf("bundle:%s:%s:%s", ds.Slug, ds.ActiveVersionID, ds.Checksum)
	if payload, cachedETag, hit := h.cache.Get(cacheKey); hit {
		w.Header().Set("ETag", cachedETag)
		w.Header().Set("X-Cache", "HIT")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(payload)
		return
	}

	rawObs, err := h.store.ListPublicObservations(r.Context(), ds.Slug, ds.ActiveVersionID)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	nonNilObs := filterNonNilObservations(rawObs)

	classifications, err := h.store.ListPublicClassifications(r.Context(), ds.ClassificationScheme)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	if classifications == nil {
		classifications = []PublicClassification{}
	}

	bundle := PublicBundleResponse{
		Dataset:          *ds,
		AvailablePeriods: domain.AvailablePeriods(nonNilObs),
		Classifications:  classifications,
		Observations:     nonNilObs,
	}

	payload, err := json.Marshal(bundle)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}

	h.cache.Set(cacheKey, payload, etag)
	w.Header().Set("X-Cache", "MISS")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload)
}

func (h *publicHandlers) handleGetObservations(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	ds, ok, err := h.resolveVisibleDataset(r.Context(), slug)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	if !ok {
		writeUniformNotFound(w, r)
		return
	}

	query, parseErr := parseObservationQuery(r)
	if parseErr != nil {
		reqID := middleware.GetReqID(r.Context())
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_QUERY_PARAMETER", parseErr.Error(), reqID)
		return
	}

	rawObs, err := h.store.ListPublicObservations(r.Context(), ds.Slug, ds.ActiveVersionID)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}

	filtered := make([]domain.Observation, 0, len(rawObs))
	for _, obs := range rawObs {
		if obs.Value == nil {
			continue
		}
		if query.RegionCode != "" && !strings.EqualFold(obs.RegionCode, query.RegionCode) {
			continue
		}
		if query.PriceBasis != "" && !strings.EqualFold(string(obs.PriceBasis), query.PriceBasis) {
			continue
		}
		if query.Measure != "" && !strings.EqualFold(obs.Measure, query.Measure) {
			continue
		}
		if query.ClassificationCode != "" && !strings.EqualFold(obs.ClassificationCode, query.ClassificationCode) {
			continue
		}
		if query.Year != nil && obs.Period.Year != *query.Year {
			continue
		}
		if query.Quarter != nil && obs.Period.Quarter != *query.Quarter {
			continue
		}
		filtered = append(filtered, obs)
	}

	total := len(filtered)
	start := query.Offset
	if start > total {
		start = total
	}
	end := start + query.Limit
	if end > total {
		end = total
	}

	w.Header().Set("ETag", buildDatasetETag(*ds))
	w.Header().Set("Cache-Control", publicCacheControlHeader)
	WriteJSON(w, http.StatusOK, PublicObservationsResponse{
		Slug:             ds.Slug,
		ActiveVersionID:  ds.ActiveVersionID,
		Total:            total,
		Limit:            query.Limit,
		Offset:           query.Offset,
		AvailablePeriods: domain.AvailablePeriods(filtered),
		Items:            filtered[start:end],
	})
}

func (h *publicHandlers) handleGetClassifications(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	ds, ok, err := h.resolveVisibleDataset(r.Context(), slug)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	if !ok {
		writeUniformNotFound(w, r)
		return
	}

	items, err := h.store.ListPublicClassifications(r.Context(), ds.ClassificationScheme)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	if items == nil {
		items = []PublicClassification{}
	}

	w.Header().Set("Cache-Control", publicCacheControlHeader)
	WriteJSON(w, http.StatusOK, map[string]any{
		"scheme": ds.ClassificationScheme,
		"items":  items,
		"total":  len(items),
	})
}

func (h *publicHandlers) handleExportDataset(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	ds, ok, err := h.resolveVisibleDataset(r.Context(), slug)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	if !ok {
		writeUniformNotFound(w, r)
		return
	}

	format := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("format")))
	if format == "" {
		format = "csv"
	}
	if format != "csv" && format != "xlsx" {
		reqID := middleware.GetReqID(r.Context())
		WriteProblemJSON(
			w,
			r,
			http.StatusBadRequest,
			"INVALID_EXPORT_FORMAT",
			"Format ekspor yang didukung hanya csv atau xlsx.",
			reqID,
		)
		return
	}

	rawObs, err := h.store.ListPublicObservations(r.Context(), ds.Slug, ds.ActiveVersionID)
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	obs := filterNonNilObservations(rawObs)

	classNames := make(map[string]string)
	if clsList, clsErr := h.store.ListPublicClassifications(r.Context(), ds.ClassificationScheme); clsErr == nil {
		for _, c := range clsList {
			classNames[c.Code] = c.Name
		}
	}

	safeSlug := sanitizeFilenamePart(ds.Slug)
	safeVer := sanitizeFilenamePart(ds.ActiveVersionID)
	if safeVer == "" {
		safeVer = fmt.Sprintf("v%d", ds.VersionNumber)
	}

	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", exportCacheControlHeader)

	if format == "csv" {
		h.writeCSVExport(w, safeSlug, safeVer, *ds, obs, classNames)
		return
	}
	h.writeXLSXExport(w, r, safeSlug, safeVer, *ds, obs, classNames)
}

func (h *publicHandlers) writeCSVExport(
	w http.ResponseWriter,
	safeSlug string,
	safeVer string,
	ds PublicDataset,
	obs []domain.Observation,
	classNames map[string]string,
) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-%s.csv"`, safeSlug, safeVer))
	w.WriteHeader(http.StatusOK)

	cw := csv.NewWriter(w)
	_ = cw.Write([]string{
		"dataset_slug",
		"region_code",
		"period",
		"price_basis",
		"classification_code",
		"classification_name",
		"measure",
		"value",
		"figure_status",
		"unit",
		"source_note",
	})

	for _, o := range obs {
		valStr := ""
		if o.Value != nil {
			valStr = strconv.FormatFloat(*o.Value, 'f', -1, 64)
		}
		_ = cw.Write([]string{
			domain.SanitizeExportCell(ds.Slug),
			domain.SanitizeExportCell(o.RegionCode),
			domain.SanitizeExportCell(o.Period.Label()),
			domain.SanitizeExportCell(string(o.PriceBasis)),
			domain.SanitizeExportCell(o.ClassificationCode),
			domain.SanitizeExportCell(classNames[o.ClassificationCode]),
			domain.SanitizeExportCell(o.Measure),
			domain.SanitizeExportCell(valStr),
			domain.SanitizeExportCell(string(o.FigureStatus)),
			domain.SanitizeExportCell(ds.Unit),
			domain.SanitizeExportCell(ds.SourceNote),
		})
	}
	cw.Flush()
}

func (h *publicHandlers) writeXLSXExport(
	w http.ResponseWriter,
	r *http.Request,
	safeSlug string,
	safeVer string,
	ds PublicDataset,
	obs []domain.Observation,
	classNames map[string]string,
) {
	f := excelize.NewFile()
	defer func() {
		_ = f.Close()
	}()

	const sheet = "Data"
	defaultSheet := f.GetSheetName(0)
	if defaultSheet != sheet {
		_ = f.SetSheetName(defaultSheet, sheet)
	}

	headers := []any{
		"dataset_slug",
		"region_code",
		"period",
		"price_basis",
		"classification_code",
		"classification_name",
		"measure",
		"value",
		"figure_status",
		"unit",
		"source_note",
	}
	_ = f.SetSheetRow(sheet, "A1", &headers)

	for i, o := range obs {
		var valCell any
		if o.Value != nil {
			valCell = *o.Value
		}
		row := []any{
			domain.SanitizeExportCell(ds.Slug),
			domain.SanitizeExportCell(o.RegionCode),
			domain.SanitizeExportCell(o.Period.Label()),
			domain.SanitizeExportCell(string(o.PriceBasis)),
			domain.SanitizeExportCell(o.ClassificationCode),
			domain.SanitizeExportCell(classNames[o.ClassificationCode]),
			domain.SanitizeExportCell(o.Measure),
			valCell,
			domain.SanitizeExportCell(string(o.FigureStatus)),
			domain.SanitizeExportCell(ds.Unit),
			domain.SanitizeExportCell(ds.SourceNote),
		}
		cellRef := fmt.Sprintf("A%d", i+2)
		_ = f.SetSheetRow(sheet, cellRef, &row)
	}

	buf, err := f.WriteToBuffer()
	if err != nil {
		writePublicStoreError(w, r)
		return
	}

	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-%s.xlsx"`, safeSlug, safeVer))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(buf.Bytes())
}

func (h *publicHandlers) handleSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	qLower := strings.ToLower(q)

	resp := PublicSearchResponse{
		Query:    q,
		Datasets: []PublicDataset{},
		Glossary: []PublicGlossaryTerm{},
	}

	if h.store == nil || qLower == "" {
		w.Header().Set("Cache-Control", publicCacheControlHeader)
		WriteJSON(w, http.StatusOK, resp)
		return
	}

	now := h.now().UTC()
	datasets, err := h.store.ListPublicDatasets(r.Context())
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	for _, ds := range datasets {
		if !isPubliclyVisible(ds, now) {
			continue
		}
		if strings.Contains(strings.ToLower(ds.Title), qLower) ||
			strings.Contains(strings.ToLower(ds.Description), qLower) ||
			strings.Contains(strings.ToLower(ds.Slug), qLower) ||
			strings.Contains(strings.ToLower(ds.Category), qLower) {
			resp.Datasets = append(resp.Datasets, ds)
		}
	}

	terms, err := h.store.ListPublicGlossary(r.Context())
	if err != nil {
		writePublicStoreError(w, r)
		return
	}
	for _, t := range terms {
		if !t.IsPublished {
			continue
		}
		if strings.Contains(strings.ToLower(t.Term), qLower) ||
			strings.Contains(strings.ToLower(t.Definition), qLower) ||
			strings.Contains(strings.ToLower(t.Slug), qLower) {
			resp.Glossary = append(resp.Glossary, t)
		}
	}

	w.Header().Set("Cache-Control", publicCacheControlHeader)
	WriteJSON(w, http.StatusOK, resp)
}

func (h *publicHandlers) handleGlossary(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		w.Header().Set("Cache-Control", publicCacheControlHeader)
		WriteJSON(w, http.StatusOK, map[string]any{"items": []PublicGlossaryTerm{}, "total": 0})
		return
	}

	terms, err := h.store.ListPublicGlossary(r.Context())
	if err != nil {
		writePublicStoreError(w, r)
		return
	}

	items := make([]PublicGlossaryTerm, 0, len(terms))
	for _, t := range terms {
		if t.IsPublished {
			items = append(items, t)
		}
	}

	w.Header().Set("Cache-Control", publicCacheControlHeader)
	WriteJSON(w, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func filterNonNilObservations(raw []domain.Observation) []domain.Observation {
	out := make([]domain.Observation, 0, len(raw))
	for _, o := range raw {
		if o.Value != nil {
			out = append(out, o)
		}
	}
	return out
}

func buildDatasetETag(ds PublicDataset) string {
	shortSum := ds.Checksum
	if len(shortSum) > 12 {
		shortSum = shortSum[:12]
	}
	if shortSum == "" {
		shortSum = strconv.Itoa(ds.VersionNumber)
	}
	return fmt.Sprintf(`"%s-%s"`, ds.ActiveVersionID, shortSum)
}

func matchesIfNoneMatch(headerVal string, etag string) bool {
	if strings.TrimSpace(headerVal) == "" {
		return false
	}
	normalize := func(tag string) string {
		tag = strings.TrimSpace(tag)
		tag = strings.TrimPrefix(tag, "W/")
		return tag
	}
	target := normalize(etag)
	for _, part := range strings.Split(headerVal, ",") {
		part = strings.TrimSpace(part)
		if part == "*" || normalize(part) == target {
			return true
		}
	}
	return false
}

func parseObservationQuery(r *http.Request) (PublicObservationQuery, error) {
	q := r.URL.Query()
	out := PublicObservationQuery{
		RegionCode:         strings.TrimSpace(q.Get("region_code")),
		PriceBasis:         strings.TrimSpace(q.Get("price_basis")),
		Measure:            strings.TrimSpace(q.Get("measure")),
		ClassificationCode: strings.TrimSpace(q.Get("classification_code")),
		Limit:              defaultObsLimit,
		Offset:             0,
	}

	if yrStr := strings.TrimSpace(q.Get("year")); yrStr != "" {
		yr, err := strconv.Atoi(yrStr)
		if err != nil || yr < 1900 || yr > 2100 {
			return out, fmt.Errorf("parameter year tidak valid")
		}
		out.Year = &yr
	}

	if qtrStr := strings.TrimSpace(q.Get("quarter")); qtrStr != "" {
		qtr, err := strconv.Atoi(qtrStr)
		if err != nil || qtr < 0 || qtr > 4 {
			return out, fmt.Errorf("parameter quarter harus bernilai 0..4")
		}
		out.Quarter = &qtr
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		lim, err := strconv.Atoi(limStr)
		if err != nil || lim < 1 || lim > maxObsLimit {
			return out, fmt.Errorf("parameter limit harus bernilai 1..%d", maxObsLimit)
		}
		out.Limit = lim
	}

	if offStr := strings.TrimSpace(q.Get("offset")); offStr != "" {
		off, err := strconv.Atoi(offStr)
		if err != nil || off < 0 {
			return out, fmt.Errorf("parameter offset tidak boleh negatif")
		}
		out.Offset = off
	}

	return out, nil
}

func sanitizeFilenamePart(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	if b.Len() == 0 {
		return "dataset"
	}
	return b.String()
}
