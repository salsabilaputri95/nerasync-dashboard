package configcode

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"gopkg.in/yaml.v3"

	"nerasync-dashboard/services/api/internal/domain"
	apisync "nerasync-dashboard/services/api/internal/sync"
)

// SheetMappingConfig memetakan satu tabel atau blok tabel di dalam tab spreadsheet.
type SheetMappingConfig struct {
	SheetName         string `yaml:"sheet_name" json:"sheet_name"`
	HeaderRow         int    `yaml:"header_row" json:"header_row"`
	DataStartRow      int    `yaml:"data_start_row" json:"data_start_row"`
	DataEndRow        int    `yaml:"data_end_row" json:"data_end_row"`
	CodeCol           string `yaml:"code_col" json:"code_col"`
	LabelCol          string `yaml:"label_col" json:"label_col"`
	DefaultRegionCode string `yaml:"default_region_code" json:"default_region_code"`
	Scheme            string `yaml:"scheme" json:"scheme"`
	PriceBasis        string `yaml:"price_basis" json:"price_basis"`
	DefaultMeasure    string `yaml:"default_measure" json:"default_measure"`
	ExpectedHeaderSig string `yaml:"expected_header_sig,omitempty" json:"expected_header_sig,omitempty"`
}

// SourceConfig merepresentasikan satu file YAML pada config/sources/*.yaml.
type SourceConfig struct {
	SourceKey        string               `yaml:"source_key" json:"source_key"`
	Name             string               `yaml:"name" json:"name"`
	Provider         string               `yaml:"provider" json:"provider"`
	ExternalIDEnv    string               `yaml:"external_id_env" json:"external_id_env"`
	Active           bool                 `yaml:"active" json:"active"`
	SyncScheduleCron string               `yaml:"sync_schedule_cron,omitempty" json:"sync_schedule_cron,omitempty"`
	ReleaseOfficers  []string             `yaml:"release_officers" json:"release_officers"`
	Sheets           []SheetMappingConfig `yaml:"sheets" json:"sheets"`
}

// ValidationThresholds menyimpan ambang batas validasi per dataset.
type ValidationThresholds struct {
	SumTolerance          float64 `yaml:"sum_tolerance" json:"sum_tolerance"`
	DistributionTolerance float64 `yaml:"distribution_tolerance" json:"distribution_tolerance"`
	GrowthTolerancePP     float64 `yaml:"growth_tolerance_pp" json:"growth_tolerance_pp"`
	RowCountDropThreshold float64 `yaml:"row_count_drop_threshold" json:"row_count_drop_threshold"`
	OutlierThresholdRatio float64 `yaml:"outlier_threshold_ratio" json:"outlier_threshold_ratio"`
}

// DatasetConfig merepresentasikan satu file YAML pada config/datasets/*.yaml.
type DatasetConfig struct {
	Slug                 string               `yaml:"slug" json:"slug"`
	Title                string               `yaml:"title" json:"title"`
	Description          string               `yaml:"description,omitempty" json:"description,omitempty"`
	Visibility           string               `yaml:"visibility" json:"visibility"`
	ClassificationScheme string               `yaml:"classification_scheme" json:"classification_scheme"`
	Unit                 string               `yaml:"unit" json:"unit"`
	BaseYear             int                  `yaml:"base_year,omitempty" json:"base_year,omitempty"`
	SourceKeys           []string             `yaml:"source_keys" json:"source_keys"`
	RevalidateTags       []string             `yaml:"revalidate_tags" json:"revalidate_tags"`
	Validation           ValidationThresholds `yaml:"validation,omitempty" json:"validation,omitempty"`
}

// Bundle berisi seluruh konfigurasi Config-as-Code yang sudah lolos validasi JSON Schema
// dan integritas referensial lintas file.
type Bundle struct {
	Sources  []SourceConfig  `json:"sources"`
	Datasets []DatasetConfig `json:"datasets"`
}

// SheetBlocksBySheet mengonversi daftar mapping YAML sumber menjadi peta blok siap pakai untuk internal/sync.
func (s SourceConfig) SheetBlocksBySheet() map[string][]apisync.SheetBlockConfig {
	out := make(map[string][]apisync.SheetBlockConfig)
	for _, sh := range s.Sheets {
		blk := apisync.SheetBlockConfig{
			HeaderRow:         sh.HeaderRow,
			DataStartRow:      sh.DataStartRow,
			DataEndRow:        sh.DataEndRow,
			CodeCol:           sh.CodeCol,
			LabelCol:          sh.LabelCol,
			DefaultRegionCode: sh.DefaultRegionCode,
			Scheme:            domain.ClassificationScheme(sh.Scheme),
			PriceBasis:        domain.PriceBasis(sh.PriceBasis),
			DefaultMeasure:    sh.DefaultMeasure,
			ExpectedHeaderSig: sh.ExpectedHeaderSig,
		}
		out[sh.SheetName] = append(out[sh.SheetName], blk)
	}
	return out
}

// LoadAndValidate membaca seluruh berkas YAML pada configDir (sources/*.yaml, datasets/*.yaml),
// memvalidasinya terhadap config/schemas/{source,dataset}.schema.json, serta mengecek integritas referensi.
func LoadAndValidate(configDir string) (*Bundle, error) {
	cleanDir := filepath.Clean(configDir)

	sourceSchema, err := compileSchemaFile(filepath.Join(cleanDir, "schemas", "source.schema.json"))
	if err != nil {
		return nil, fmt.Errorf("compile source schema: %w", err)
	}
	datasetSchema, err := compileSchemaFile(filepath.Join(cleanDir, "schemas", "dataset.schema.json"))
	if err != nil {
		return nil, fmt.Errorf("compile dataset schema: %w", err)
	}

	sourceFiles, err := listYAMLFiles(filepath.Join(cleanDir, "sources"))
	if err != nil {
		return nil, fmt.Errorf("list source configs: %w", err)
	}
	datasetFiles, err := listYAMLFiles(filepath.Join(cleanDir, "datasets"))
	if err != nil {
		return nil, fmt.Errorf("list dataset configs: %w", err)
	}

	bundle := &Bundle{
		Sources:  make([]SourceConfig, 0, len(sourceFiles)),
		Datasets: make([]DatasetConfig, 0, len(datasetFiles)),
	}

	seenSources := make(map[string]string, len(sourceFiles))
	for _, f := range sourceFiles {
		var cfg SourceConfig
		if err := loadValidatedYAML(f, sourceSchema, &cfg); err != nil {
			return nil, err
		}
		for _, sh := range cfg.Sheets {
			if sh.DataStartRow <= sh.HeaderRow {
				return nil, fmt.Errorf("%s: sheet %q data_start_row (%d) harus lebih besar dari header_row (%d)", filepath.Base(f), sh.SheetName, sh.DataStartRow, sh.HeaderRow)
			}
			if sh.DataEndRow > 0 && sh.DataEndRow < sh.DataStartRow {
				return nil, fmt.Errorf("%s: sheet %q data_end_row (%d) < data_start_row (%d)", filepath.Base(f), sh.SheetName, sh.DataEndRow, sh.DataStartRow)
			}
		}
		if prev, dup := seenSources[cfg.SourceKey]; dup {
			return nil, fmt.Errorf("duplikat source_key %q pada %s dan %s", cfg.SourceKey, prev, filepath.Base(f))
		}
		seenSources[cfg.SourceKey] = filepath.Base(f)
		bundle.Sources = append(bundle.Sources, cfg)
	}

	seenSlugs := make(map[string]string, len(datasetFiles))
	for _, f := range datasetFiles {
		var cfg DatasetConfig
		if err := loadValidatedYAML(f, datasetSchema, &cfg); err != nil {
			return nil, err
		}
		if prev, dup := seenSlugs[cfg.Slug]; dup {
			return nil, fmt.Errorf("duplikat slug dataset %q pada %s dan %s", cfg.Slug, prev, filepath.Base(f))
		}
		for _, sk := range cfg.SourceKeys {
			if _, ok := seenSources[sk]; !ok {
				return nil, fmt.Errorf("%s: source_key %q tidak ditemukan di config/sources/*.yaml", filepath.Base(f), sk)
			}
		}
		seenSlugs[cfg.Slug] = filepath.Base(f)
		bundle.Datasets = append(bundle.Datasets, cfg)
	}

	return bundle, nil
}

// FindSource mencari konfigurasi sumber berdasarkan source_key.
func (b *Bundle) FindSource(sourceKey string) (SourceConfig, bool) {
	for _, s := range b.Sources {
		if s.SourceKey == sourceKey {
			return s, true
		}
	}
	return SourceConfig{}, false
}

func compileSchemaFile(path string) (*jsonschema.Schema, error) {
	raw, err := os.ReadFile(filepath.Clean(path))
	if err != nil {
		return nil, fmt.Errorf("read schema %s: %w", path, err)
	}
	doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("parse schema json %s: %w", path, err)
	}
	compiler := jsonschema.NewCompiler()
	uri := "file:///" + filepath.ToSlash(filepath.Clean(path))
	if err := compiler.AddResource(uri, doc); err != nil {
		return nil, fmt.Errorf("add schema resource: %w", err)
	}
	sch, err := compiler.Compile(uri)
	if err != nil {
		return nil, fmt.Errorf("compile schema: %w", err)
	}
	return sch, nil
}

func listYAMLFiles(dir string) ([]string, error) {
	entries, err := os.ReadDir(filepath.Clean(dir))
	if err != nil {
		return nil, err
	}
	var files []string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		lower := strings.ToLower(e.Name())
		if strings.HasSuffix(lower, ".yaml") || strings.HasSuffix(lower, ".yml") {
			files = append(files, filepath.Join(dir, e.Name()))
		}
	}
	sort.Strings(files)
	return files, nil
}

func loadValidatedYAML(path string, schema *jsonschema.Schema, target any) error {
	raw, err := os.ReadFile(filepath.Clean(path))
	if err != nil {
		return fmt.Errorf("read yaml %s: %w", path, err)
	}

	var generic any
	if err := yaml.Unmarshal(raw, &generic); err != nil {
		return fmt.Errorf("parse yaml %s: %w", filepath.Base(path), err)
	}

	if err := schema.Validate(generic); err != nil {
		return fmt.Errorf("schema validation failed for %s: %w", filepath.Base(path), err)
	}

	if err := yaml.Unmarshal(raw, target); err != nil {
		return fmt.Errorf("decode struct %s: %w", filepath.Base(path), err)
	}
	return nil
}
