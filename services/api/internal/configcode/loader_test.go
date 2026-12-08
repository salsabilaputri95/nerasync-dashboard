package configcode_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"nerasync-dashboard/services/api/internal/configcode"
)

func TestLoadAndValidateRepoConfig(t *testing.T) {
	t.Parallel()

	repoConfigDir := filepath.Join("..", "..", "..", "..", "config")
	bundle, err := configcode.LoadAndValidate(repoConfigDir)
	if err != nil {
		t.Fatalf("LoadAndValidate(repo config) failed: %v", err)
	}

	if len(bundle.Sources) == 0 {
		t.Fatal("expected at least 1 source config")
	}
	if len(bundle.Datasets) < 3 {
		t.Fatalf("datasets count = %d, want >= 3", len(bundle.Datasets))
	}

	src, ok := bundle.FindSource("src_pdrb_sulsel")
	if !ok {
		t.Fatal("expected src_pdrb_sulsel in repo config")
	}
	if _, missing := bundle.FindSource("src_not_found"); missing {
		t.Fatal("expected FindSource to return false for unknown source")
	}
	blocks := src.SheetBlocksBySheet()
	if len(blocks["PDRB"]) != 2 {
		t.Fatalf("PDRB stacked blocks = %d, want 2", len(blocks["PDRB"]))
	}
}

func TestLoadAndValidateRejectsBrokenSchemaAndReferences(t *testing.T) {
	t.Parallel()

	repoSchemas := filepath.Join("..", "..", "..", "..", "config", "schemas")
	copySchemas := func(t *testing.T, dst string) {
		t.Helper()
		for _, sub := range []string{"schemas", "sources", "datasets"} {
			if err := os.MkdirAll(filepath.Join(dst, sub), 0o750); err != nil {
				t.Fatalf("mkdir %s: %v", sub, err)
			}
		}
		srcRoot, err := os.OpenRoot(repoSchemas)
		if err != nil {
			t.Fatalf("open schema root: %v", err)
		}
		defer func() { _ = srcRoot.Close() }()

		dstRoot, err := os.OpenRoot(filepath.Join(dst, "schemas"))
		if err != nil {
			t.Fatalf("open dst schema root: %v", err)
		}
		defer func() { _ = dstRoot.Close() }()

		for _, name := range []string{"source.schema.json", "dataset.schema.json"} {
			raw, err := srcRoot.ReadFile(name)
			if err != nil {
				t.Fatalf("read schema %s: %v", name, err)
			}
			if err := dstRoot.WriteFile(name, raw, 0o600); err != nil {
				t.Fatalf("write schema %s: %v", name, err)
			}
		}
	}

	t.Run("rejects dataset referencing unknown source_key", func(t *testing.T) {
		t.Parallel()
		tmp := t.TempDir()
		copySchemas(t, tmp)

		dsRoot, err := os.OpenRoot(filepath.Join(tmp, "datasets"))
		if err != nil {
			t.Fatalf("open datasets root: %v", err)
		}
		defer func() { _ = dsRoot.Close() }()

		dsYAML := `
slug: pdrb-test
title: Dataset Uji Referensi
visibility: public
classification_scheme: PDRB_LU
unit: Miliar Rupiah
source_keys:
  - src_tidak_ada
revalidate_tags:
  - home
`
		if err := dsRoot.WriteFile("test.yaml", []byte(dsYAML), 0o600); err != nil {
			t.Fatalf("write dataset yaml: %v", err)
		}

		_, err = configcode.LoadAndValidate(tmp)
		if err == nil || !strings.Contains(err.Error(), "tidak ditemukan") {
			t.Fatalf("expected missing source_key error, got %v", err)
		}
	})

	t.Run("rejects source with invalid schema field and bad row range", func(t *testing.T) {
		t.Parallel()
		tmp := t.TempDir()
		copySchemas(t, tmp)

		srcRoot, err := os.OpenRoot(filepath.Join(tmp, "sources"))
		if err != nil {
			t.Fatalf("open sources root: %v", err)
		}
		defer func() { _ = srcRoot.Close() }()

		badSrc := `
source_key: INVALID_KEY
provider: unknown_provider
external_id_env: SINERGI_TEST_ID
active: true
release_officers:
  - pj@bps.go.id
sheets: []
`
		if err := srcRoot.WriteFile("bad.yaml", []byte(badSrc), 0o600); err != nil {
			t.Fatalf("write bad source yaml: %v", err)
		}

		_, err = configcode.LoadAndValidate(tmp)
		if err == nil || !strings.Contains(err.Error(), "schema validation failed") {
			t.Fatalf("expected schema validation error, got %v", err)
		}

		badRows := `
source_key: src_bad_rows
provider: gsheets
external_id_env: SINERGI_TEST_ID
active: true
release_officers:
  - pj@bps.go.id
sheets:
  - sheet_name: LU_ADHK
    header_row: 5
    data_start_row: 4
    code_col: A
    label_col: B
    scheme: PDRB_LU
    price_basis: ADHK
    default_measure: nilai
`
		if err := srcRoot.WriteFile("bad.yaml", []byte(badRows), 0o600); err != nil {
			t.Fatalf("write badRows yaml: %v", err)
		}
		_, err = configcode.LoadAndValidate(tmp)
		if err == nil || !strings.Contains(err.Error(), "data_start_row") {
			t.Fatalf("expected data_start_row error, got %v", err)
		}
	})
}
