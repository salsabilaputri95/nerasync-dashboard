package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"nerasync-dashboard/services/api/internal/configcode"
	apisync "nerasync-dashboard/services/api/internal/sync"
)

const version = "1.0.0-f5"

func main() {
	if err := runCLI(context.Background(), os.Args[1:], os.Stdout, os.Stderr, &http.Client{Timeout: 30 * time.Second}); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func runCLI(ctx context.Context, args []string, stdout io.Writer, stderr io.Writer, client *http.Client) error {
	if len(args) == 0 {
		printUsage(stdout)
		return nil
	}

	switch args[0] {
	case "version":
		_, _ = fmt.Fprintf(stdout, "syncctl %s\n", version)
		return nil
	case "validate-config":
		return cmdValidateConfig(args[1:], stdout)
	case "dry-run":
		return cmdDryRun(ctx, args[1:], stdout)
	case "config-sync":
		return cmdConfigSync(ctx, args[1:], stdout, client)
	case "sync":
		return cmdCronSync(ctx, args[1:], stdout, client)
	case "rollback":
		return cmdRollback(ctx, args[1:], stdout, client)
	case "retention":
		return cmdRetention(ctx, args[1:], stdout, client)
	default:
		printUsage(stderr)
		return fmt.Errorf("perintah tidak dikenal: %q", args[0])
	}
}

func printUsage(w io.Writer) {
	_, _ = fmt.Fprintf(w, `syncctl %s — CLI Operasional Config-as-Code SINERGI

Perintah tersedia:
  version          Menampilkan versi syncctl
  validate-config  Memvalidasi seluruh YAML pada config/{sources,datasets} terhadap JSON Schema
  dry-run          Menjalankan ekstraksi + validasi lokal pada file .xlsx
  config-sync      Mengirim bundle Config-as-Code ke POST /api/v1/internal/config/sync
  sync             Memicu cron sync pada POST /api/v1/internal/cron/sync (CRON_SECRET)
  rollback         Menjalankan rollback ber-audit pada POST /api/v1/internal/datasets/{slug}/rollback
  retention        Menjalankan pemeliharaan retensi pada POST /api/v1/internal/maintenance/retention
`, version)
}

func cmdValidateConfig(args []string, stdout io.Writer) error {
	fs := flag.NewFlagSet("validate-config", flag.ContinueOnError)
	configDir := fs.String("config-dir", "config", "Direktori root Config-as-Code")
	if err := fs.Parse(args); err != nil {
		return err
	}

	bundle, err := configcode.LoadAndValidate(*configDir)
	if err != nil {
		return err
	}

	_, _ = fmt.Fprintf(stdout, "OK: %d sources, %d datasets tervalidasi (%s)\n", len(bundle.Sources), len(bundle.Datasets), *configDir)
	return nil
}

func cmdDryRun(ctx context.Context, args []string, stdout io.Writer) error {
	fs := flag.NewFlagSet("dry-run", flag.ContinueOnError)
	filePath := fs.String("file", "", "Path berkas .xlsx lokal")
	sourceKey := fs.String("source-key", "", "Kunci sumber (cocok dengan config/sources/*.yaml)")
	configDir := fs.String("config-dir", "config", "Direktori Config-as-Code")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if strings.TrimSpace(*filePath) == "" || strings.TrimSpace(*sourceKey) == "" {
		return errors.New("flag --file dan --source-key wajib diisi")
	}

	bundle, err := configcode.LoadAndValidate(*configDir)
	if err != nil {
		return err
	}
	src, ok := bundle.FindSource(*sourceKey)
	if !ok {
		return fmt.Errorf("source_key %q tidak ditemukan pada %s", *sourceKey, *configDir)
	}

	wb, err := apisync.ExtractXLSXFile(ctx, *filePath)
	if err != nil {
		return err
	}

	coord := &apisync.Coordinator{}
	res, err := coord.Execute(ctx, apisync.SyncRequest{
		RunID:       fmt.Sprintf("dryrun-%d", time.Now().UTC().Unix()),
		SourceKey:   src.SourceKey,
		Trigger:     "syncctl-dry-run",
		IsDryRun:    true,
		Workbook:    wb,
		SheetBlocks: src.SheetBlocksBySheet(),
	})
	if err != nil {
		return err
	}

	enc := json.NewEncoder(stdout)
	enc.SetIndent("", "  ")
	return enc.Encode(res)
}

func cmdConfigSync(ctx context.Context, args []string, stdout io.Writer, client *http.Client) error {
	fs := flag.NewFlagSet("config-sync", flag.ContinueOnError)
	apiURL := fs.String("api-url", os.Getenv("SINERGI_API_BASE_URL"), "Base URL API SINERGI")
	configDir := fs.String("config-dir", "config", "Direktori Config-as-Code")
	reason := fs.String("reason", "GitHub Actions Config-as-Code sync", "Alasan audit")
	actor := fs.String("actor", "syncctl-ci", "Nama aktor")
	if err := fs.Parse(args); err != nil {
		return err
	}

	token := strings.TrimSpace(os.Getenv("INTERNAL_API_TOKEN"))
	if token == "" {
		return errors.New("env INTERNAL_API_TOKEN wajib disetel")
	}
	if strings.TrimSpace(*apiURL) == "" {
		return errors.New("flag --api-url atau env SINERGI_API_BASE_URL wajib disetel")
	}

	bundle, err := configcode.LoadAndValidate(*configDir)
	if err != nil {
		return err
	}

	payload := map[string]any{
		"sources":  bundle.Sources,
		"datasets": bundle.Datasets,
		"reason":   *reason,
		"actor":    *actor,
	}
	return postJSONWithBearer(ctx, client, *apiURL, "/api/v1/internal/config/sync", token, payload, stdout)
}

func cmdCronSync(ctx context.Context, args []string, stdout io.Writer, client *http.Client) error {
	fs := flag.NewFlagSet("sync", flag.ContinueOnError)
	apiURL := fs.String("api-url", os.Getenv("SINERGI_API_BASE_URL"), "Base URL API SINERGI")
	sourceKey := fs.String("source-key", "", "Opsional source_key tertentu")
	if err := fs.Parse(args); err != nil {
		return err
	}

	secret := strings.TrimSpace(os.Getenv("CRON_SECRET"))
	if secret == "" {
		return errors.New("env CRON_SECRET wajib disetel")
	}
	if strings.TrimSpace(*apiURL) == "" {
		return errors.New("flag --api-url atau env SINERGI_API_BASE_URL wajib disetel")
	}

	payload := map[string]string{
		"source_key": strings.TrimSpace(*sourceKey),
		"mode":       "cron",
	}
	return postJSONWithBearer(ctx, client, *apiURL, "/api/v1/internal/cron/sync", secret, payload, stdout)
}

func cmdRollback(ctx context.Context, args []string, stdout io.Writer, client *http.Client) error {
	fs := flag.NewFlagSet("rollback", flag.ContinueOnError)
	apiURL := fs.String("api-url", os.Getenv("SINERGI_API_BASE_URL"), "Base URL API SINERGI")
	slug := fs.String("slug", "", "Slug dataset publik")
	targetVersion := fs.String("target-version", "", "ID versi tujuan rollback")
	reason := fs.String("reason", "", "Alasan rollback (wajib untuk audit_logs)")
	actor := fs.String("actor", "ops-github-actions", "Email/identitas pelaku rollback")
	if err := fs.Parse(args); err != nil {
		return err
	}

	token := strings.TrimSpace(os.Getenv("INTERNAL_API_TOKEN"))
	if token == "" {
		return errors.New("env INTERNAL_API_TOKEN wajib disetel")
	}
	if strings.TrimSpace(*apiURL) == "" || strings.TrimSpace(*slug) == "" || strings.TrimSpace(*targetVersion) == "" {
		return errors.New("flag --api-url, --slug, dan --target-version wajib diisi")
	}
	if strings.TrimSpace(*reason) == "" {
		return errors.New("flag --reason wajib diisi untuk pencatatan audit_logs")
	}

	apiPath := "/api/v1/internal/datasets/" + url.PathEscape(strings.TrimSpace(*slug)) + "/rollback"
	payload := map[string]string{
		"target_version_id": strings.TrimSpace(*targetVersion),
		"reason":            strings.TrimSpace(*reason),
		"actor":             strings.TrimSpace(*actor),
	}
	return postJSONWithBearer(ctx, client, *apiURL, apiPath, token, payload, stdout)
}

func cmdRetention(ctx context.Context, args []string, stdout io.Writer, client *http.Client) error {
	fs := flag.NewFlagSet("retention", flag.ContinueOnError)
	apiURL := fs.String("api-url", os.Getenv("SINERGI_API_BASE_URL"), "Base URL API SINERGI")
	if err := fs.Parse(args); err != nil {
		return err
	}

	secret := strings.TrimSpace(os.Getenv("CRON_SECRET"))
	if secret == "" {
		return errors.New("env CRON_SECRET wajib disetel")
	}
	if strings.TrimSpace(*apiURL) == "" {
		return errors.New("flag --api-url atau env SINERGI_API_BASE_URL wajib disetel")
	}

	return postJSONWithBearer(ctx, client, *apiURL, "/api/v1/internal/maintenance/retention", secret, map[string]any{}, stdout)
}

func parseSafeAPIURL(rawBase string, apiPath string) (*url.URL, error) {
	u, err := url.Parse(strings.TrimRight(strings.TrimSpace(rawBase), "/"))
	if err != nil {
		return nil, fmt.Errorf("invalid api-url: %w", err)
	}
	if (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return nil, errors.New("api-url wajib memakai skema http/https dan host valid")
	}
	return &url.URL{
		Scheme: u.Scheme,
		Host:   u.Host,
		Path:   strings.TrimRight(u.Path, "/") + apiPath,
	}, nil
}

func postJSONWithBearer(ctx context.Context, client *http.Client, apiBase string, apiPath string, bearer string, payload any, stdout io.Writer) error {
	targetURL, err := parseSafeAPIURL(apiBase, apiPath)
	if err != nil {
		return err
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal payload: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://localhost", bytes.NewReader(raw))
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}
	req.URL = targetURL
	req.Host = targetURL.Host
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+bearer)

	transport := client.Transport
	if transport == nil {
		transport = http.DefaultTransport
	}
	resp, err := transport.RoundTrip(req)
	if err != nil {
		return fmt.Errorf("request failed: %w", err)
	}
	defer func() {
		_ = resp.Body.Close()
	}()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("server returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	_, _ = fmt.Fprintln(stdout, strings.TrimSpace(string(body)))
	return nil
}
