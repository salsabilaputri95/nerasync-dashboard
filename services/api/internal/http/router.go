package http

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/go-chi/httprate"

	"nerasync-dashboard/services/api/internal/domain"
)

// ReadinessPinger mengecek keterhubungan ke penyimpanan data publik.
type ReadinessPinger interface {
	Configured() bool
	Ping(ctx context.Context) error
}

// RouterDeps mengumpulkan seluruh dependensi opsional untuk merakit Chi router SINERGI.
type RouterDeps struct {
	AppEnv                  string
	CORSAllowedOrigins      []string
	Pinger                  ReadinessPinger
	PublicStore             PublicReaderStore
	PublicCache             *PublicCache
	Webhook                 WebhookConfig
	Internal                InternalConfig
	Now                     func() time.Time
	PublicRateLimitPerMin   int
	ExportRateLimitPerMin   int
	WebhookRateLimitPerMin  int
	InternalRateLimitPerMin int
}

// NewRouter membangun Chi router dengan middleware CORS, RequestID, rate limiting,
// serta endpoint walking skeleton (/healthz, /readyz, /api/v1/public/ping).
func NewRouter(appEnv string, corsAllowedOrigins []string, pinger ReadinessPinger) http.Handler {
	return NewRouterWithDeps(RouterDeps{
		AppEnv:             appEnv,
		CORSAllowedOrigins: corsAllowedOrigins,
		Pinger:             pinger,
	})
}

// NewRouterWithDeps membangun Chi router lengkap mencakup PEP-1 (Public API + LRU Cache + Export),
// PEP-2 (Webhook Google Sheets HMAC), dan PEP-3 (Internal Admin & Cron Bearer Auth).
func NewRouterWithDeps(deps RouterDeps) http.Handler {
	nowFn := deps.Now
	if nowFn == nil {
		nowFn = time.Now
	}

	pubLimit := deps.PublicRateLimitPerMin
	if pubLimit <= 0 {
		pubLimit = 120
	}
	exportLimit := deps.ExportRateLimitPerMin
	if exportLimit <= 0 {
		exportLimit = 10
	}
	webhookLimit := deps.WebhookRateLimitPerMin
	if webhookLimit <= 0 {
		webhookLimit = 20
	}
	internalLimit := deps.InternalRateLimitPerMin
	if internalLimit <= 0 {
		internalLimit = 60
	}

	cache := deps.PublicCache
	if cache == nil {
		cache, _ = NewPublicCache(DefaultPublicCacheEntries, DefaultPublicCacheTTL, nowFn)
	}

	pubHandlers := newPublicHandlers(deps.PublicStore, cache, nowFn)
	whHandlers := newWebhookHandlers(deps.Webhook, nowFn)
	intHandlers := newInternalHandlers(deps.Internal, nowFn)

	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(injectRequestIDHeader)
	r.Use(securityHeadersMiddleware)
	// Baca IP klien dari hop proxy tepercaya terdekat (bukan middleware.RealIP yang rentan spoofing XFF).
	r.Use(middleware.ClientIPFromXFFTrustedProxies(1))
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   deps.CORSAllowedOrigins,
		AllowedMethods:   []string{http.MethodGet, http.MethodHead, http.MethodOptions},
		AllowedHeaders:   []string{"Accept", "Content-Type", "If-None-Match", "X-Request-Id"},
		ExposedHeaders:   []string{"ETag", "X-Request-Id"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		writeUniformNotFound(w, req)
	})

	r.Get("/healthz", func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		WriteJSON(w, http.StatusOK, domain.HealthReport{
			Status:    "ok",
			Service:   "sinergi-api",
			Phase:     "F2",
			Timestamp: nowFn().UTC(),
		})
	})

	r.Get("/readyz", func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		reqID := middleware.GetReqID(req.Context())

		dbConfigured := deps.Pinger != nil && deps.Pinger.Configured()
		dbReachable := false
		if dbConfigured {
			if err := deps.Pinger.Ping(req.Context()); err == nil {
				dbReachable = true
			}
		}

		report, ok := domain.EvaluateReadiness(deps.AppEnv, dbConfigured, dbReachable)
		if !ok {
			WriteProblemJSON(
				w,
				req,
				http.StatusServiceUnavailable,
				"SERVICE_UNAVAILABLE",
				"Layanan belum siap melayani permintaan publik.",
				reqID,
			)
			return
		}

		WriteJSON(w, http.StatusOK, report)
	})

	// PEP-1: Public Read-Only API (sinergi_public_reader)
	r.Route("/api/v1/public", func(pub chi.Router) {
		pub.Use(httprate.Limit(pubLimit, time.Minute, httprate.WithKeyFuncs(clientIPKeyFunc)))

		pub.Get("/ping", func(w http.ResponseWriter, req *http.Request) {
			w.Header().Set("Cache-Control", publicCacheControlHeader)
			WriteJSON(w, http.StatusOK, domain.PublicPingResponse{
				Message: "Hello SINERGI",
				Service: "sinergi-api",
				Phase:   "F2",
			})
		})

		pub.Get("/summary", pubHandlers.handleSummary)
		pub.Get("/datasets", pubHandlers.handleListDatasets)
		pub.Get("/datasets/{slug}", pubHandlers.handleGetDataset)
		pub.Get("/datasets/{slug}/bundle", pubHandlers.handleGetBundle)
		pub.Get("/datasets/{slug}/observations", pubHandlers.handleGetObservations)
		pub.Get("/datasets/{slug}/classifications", pubHandlers.handleGetClassifications)
		pub.Get("/search", pubHandlers.handleSearch)
		pub.Get("/glossary", pubHandlers.handleGlossary)

		pub.With(
			httprate.Limit(exportLimit, time.Minute, httprate.WithKeyFuncs(clientIPKeyFunc)),
		).Get("/datasets/{slug}/export", pubHandlers.handleExportDataset)
	})

	// PEP-2: Webhook Google Sheets (HMAC-SHA256 + Nonce + Release Officers)
	r.Route("/api/v1/webhooks", func(wh chi.Router) {
		wh.Use(httprate.Limit(webhookLimit, time.Minute, httprate.WithKeyFuncs(clientIPKeyFunc)))
		wh.Post("/gsheets", whHandlers.handleGSheetsWebhook)
		wh.Get("/gsheets/runs/{id}", whHandlers.handleGetRunStatus)
	})

	// PEP-3: Internal Admin & Cron (Constant-Time Bearer Auth + Audit Log)
	r.Route("/api/v1/internal", func(in chi.Router) {
		in.Use(httprate.Limit(internalLimit, time.Minute, httprate.WithKeyFuncs(clientIPKeyFunc)))

		in.Group(func(admin chi.Router) {
			admin.Use(intHandlers.requireBearer(intHandlers.internalTokens, "internal_admin"))
			admin.Post("/datasets/{slug}/rollback", intHandlers.handleRollbackDataset)
			admin.Post("/config/sync", intHandlers.handleConfigSync)
			admin.Post("/mappings/dry-run", intHandlers.handleMappingDryRun)
			admin.Get("/versions/{id}/diff", intHandlers.handleVersionDiff)
			admin.Post("/versions/{id}/approve", intHandlers.handleApproveVersion)
			admin.Post("/versions/{id}/reject", intHandlers.handleRejectVersion)
			admin.Post("/versions/{id}/restore-archive", intHandlers.handleRestoreArchive)
		})

		in.Group(func(cron chi.Router) {
			cron.Use(intHandlers.requireBearer(intHandlers.cronSecrets, "internal_cron"))
			cron.Post("/cron/sync", intHandlers.handleCronSync)
			cron.Post("/maintenance/retention", intHandlers.handleMaintenanceRetention)
		})
	})

	return r
}

func injectRequestIDHeader(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if reqID := middleware.GetReqID(r.Context()); reqID != "" {
			w.Header().Set("X-Request-Id", reqID)
		}
		next.ServeHTTP(w, r)
	})
}

func securityHeadersMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cross-Origin-Resource-Policy", "same-site")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		next.ServeHTTP(w, r)
	})
}

func clientIPKeyFunc(r *http.Request) (string, error) {
	if ip := middleware.GetClientIP(r.Context()); ip != "" {
		return ip, nil
	}
	return httprate.KeyByIP(r)
}
