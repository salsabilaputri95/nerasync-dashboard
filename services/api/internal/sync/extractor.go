package sync

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"
)

const (
	// MaxWorkbookBytes membatasi ukuran file .xlsx yang diizinkan (20 MB, ADR-09).
	MaxWorkbookBytes int64 = 20 * 1024 * 1024
)

var (
	// ErrWorkbookTooLarge dikembalikan jika ukuran file .xlsx melampaui batas 20 MB.
	ErrWorkbookTooLarge = errors.New("workbook exceeds maximum allowed size")
	// ErrSheetNotFound dikembalikan jika sheet yang diminta tidak ditemukan.
	ErrSheetNotFound = errors.New("sheet not found in workbook")
)

// RawCell merepresentasikan satu sel mentah hasil ekstraksi beserta koordinat eksaknya.
type RawCell struct {
	Ref                  string
	Col                  string
	Row                  int
	Value                string
	IsError              bool
	FormulaNoCachedValue bool
}

// RawSheet menyimpan baris-baris sel mentah dari satu sheet workbook.
type RawSheet struct {
	Name string
	Rows [][]RawCell
}

// RawWorkbook menyimpan seluruh sheet hasil ekstraksi streaming.
type RawWorkbook struct {
	Sheets     map[string]*RawSheet
	SheetOrder []string
}

// SheetsFetcher mengabstraksikan sumber data Google Sheets API v4 / Drive API v3.
type SheetsFetcher interface {
	ModifiedTime(ctx context.Context, externalID string) (time.Time, error)
	FetchWorkbook(ctx context.Context, externalID string, sheetNames []string) (*RawWorkbook, error)
}

// ExtractXLSXFile membaca file .xlsx secara aman dengan batas ukuran <= 20 MB
// dan iterator streaming excelize.Rows().
func ExtractXLSXFile(ctx context.Context, path string) (*RawWorkbook, error) {
	cleanPath := filepath.Clean(path)
	info, err := os.Stat(cleanPath)
	if err != nil {
		return nil, fmt.Errorf("stat xlsx file: %w", err)
	}
	if info.Size() > MaxWorkbookBytes {
		return nil, fmt.Errorf("%w: %d bytes", ErrWorkbookTooLarge, info.Size())
	}

	f, err := os.Open(cleanPath)
	if err != nil {
		return nil, fmt.Errorf("open xlsx file: %w", err)
	}
	defer func() {
		_ = f.Close()
	}()

	return ExtractXLSXStream(ctx, f, MaxWorkbookBytes)
}

// ExtractXLSXStream membaca stream .xlsx dengan batas byte eksplisit,
// menggunakan excelize.Rows() (streaming hemat RAM) sekaligus mendeteksi
// sel error Excel (#REF!, #DIV/0!, dll.) dan rumus tanpa cached value.
func ExtractXLSXStream(ctx context.Context, r io.Reader, maxBytes int64) (*RawWorkbook, error) {
	if maxBytes <= 0 {
		maxBytes = MaxWorkbookBytes
	}

	limited := io.LimitReader(r, maxBytes+1)
	rawBytes, err := io.ReadAll(limited)
	if err != nil {
		return nil, fmt.Errorf("read xlsx stream: %w", err)
	}
	if int64(len(rawBytes)) > maxBytes {
		return nil, fmt.Errorf("%w: limit %d bytes", ErrWorkbookTooLarge, maxBytes)
	}

	if err := ctx.Err(); err != nil {
		return nil, err
	}

	// Inspeksi XML ringan untuk menandai sel rumus tanpa cached value dan sel error t="e".
	cellFlags, err := scanOOXMLCellFlags(rawBytes)
	if err != nil {
		return nil, fmt.Errorf("scan ooxml flags: %w", err)
	}

	wbFile, err := excelize.OpenReader(bytes.NewReader(rawBytes))
	if err != nil {
		return nil, fmt.Errorf("open excelize workbook: %w", err)
	}
	defer func() {
		_ = wbFile.Close()
	}()

	result := &RawWorkbook{
		Sheets:     make(map[string]*RawSheet),
		SheetOrder: wbFile.GetSheetList(),
	}

	for _, sheetName := range result.SheetOrder {
		if err := ctx.Err(); err != nil {
			return nil, err
		}

		rowIter, err := wbFile.Rows(sheetName)
		if err != nil {
			return nil, fmt.Errorf("open streaming iterator for sheet %q: %w", sheetName, err)
		}

		sheet := &RawSheet{Name: sheetName}
		flagsForSheet := cellFlags[sheetName]
		rowNum := 0

		for rowIter.Next() {
			if err := ctx.Err(); err != nil {
				_ = rowIter.Close()
				return nil, err
			}
			rowNum++

			cols, err := rowIter.Columns(excelize.Options{RawCellValue: true})
			if err != nil {
				_ = rowIter.Close()
				return nil, fmt.Errorf("read columns sheet %q row %d: %w", sheetName, rowNum, err)
			}

			rawRow := make([]RawCell, 0, len(cols))
			for colIdx, val := range cols {
				colName, err := excelize.ColumnNumberToName(colIdx + 1)
				if err != nil {
					_ = rowIter.Close()
					return nil, fmt.Errorf("convert col index %d: %w", colIdx+1, err)
				}
				ref := fmt.Sprintf("%s%d", colName, rowNum)
				fl := flagsForSheet[ref]

				trimmed := strings.TrimSpace(val)
				isErr := fl.isError || isExcelErrorValue(trimmed)
				if isErr && trimmed == "" && fl.errorText != "" {
					trimmed = fl.errorText
				}

				rawRow = append(rawRow, RawCell{
					Ref:                  ref,
					Col:                  colName,
					Row:                  rowNum,
					Value:                trimmed,
					IsError:              isErr,
					FormulaNoCachedValue: fl.formulaNoCache,
				})
			}

			// Tangkap sel di ujung baris yang hanya memiliki rumus tanpa cached value (sering dilewati Columns()).
			if len(flagsForSheet) > 0 {
				present := make(map[string]struct{}, len(rawRow))
				for _, c := range rawRow {
					present[c.Ref] = struct{}{}
				}
				for ref, fl := range flagsForSheet {
					if fl.row != rowNum {
						continue
					}
					if _, exists := present[ref]; exists {
						continue
					}
					rawRow = append(rawRow, RawCell{
						Ref:                  ref,
						Col:                  fl.col,
						Row:                  rowNum,
						Value:                fl.errorText,
						IsError:              fl.isError,
						FormulaNoCachedValue: fl.formulaNoCache,
					})
				}
			}

			sheet.Rows = append(sheet.Rows, rawRow)
		}

		if err := rowIter.Error(); err != nil {
			_ = rowIter.Close()
			return nil, fmt.Errorf("iterate sheet %q: %w", sheetName, err)
		}
		if err := rowIter.Close(); err != nil {
			return nil, fmt.Errorf("close iterator sheet %q: %w", sheetName, err)
		}

		result.Sheets[sheetName] = sheet
	}

	return result, nil
}

type xmlCellFlag struct {
	row            int
	col            string
	isError        bool
	errorText      string
	formulaNoCache bool
}

func scanOOXMLCellFlags(raw []byte) (map[string]map[string]xmlCellFlag, error) {
	zr, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return nil, err
	}

	files := make(map[string]*zip.File, len(zr.File))
	for _, f := range zr.File {
		files[strings.TrimPrefix(f.Name, "/")] = f
	}

	wbFile, ok := files["xl/workbook.xml"]
	if !ok {
		return map[string]map[string]xmlCellFlag{}, nil
	}
	relsFile, ok := files["xl/_rels/workbook.xml.rels"]
	if !ok {
		return map[string]map[string]xmlCellFlag{}, nil
	}

	type wbSheet struct {
		Name string `xml:"name,attr"`
		RID  string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
	}
	type wbDoc struct {
		Sheets []wbSheet `xml:"sheets>sheet"`
	}
	type relItem struct {
		ID     string `xml:"Id,attr"`
		Target string `xml:"Target,attr"`
	}
	type relsDoc struct {
		Rels []relItem `xml:"Relationship"`
	}

	var wb wbDoc
	if err := decodeZipXML(wbFile, &wb); err != nil {
		return nil, err
	}
	var rels relsDoc
	if err := decodeZipXML(relsFile, &rels); err != nil {
		return nil, err
	}

	relTarget := make(map[string]string, len(rels.Rels))
	for _, r := range rels.Rels {
		target := strings.TrimPrefix(r.Target, "/")
		if !strings.HasPrefix(target, "xl/") {
			target = "xl/" + target
		}
		relTarget[r.ID] = target
	}

	out := make(map[string]map[string]xmlCellFlag, len(wb.Sheets))
	for _, sh := range wb.Sheets {
		targetPath := relTarget[sh.RID]
		sf, ok := files[targetPath]
		if !ok {
			continue
		}
		flags, err := scanWorksheetFlags(sf)
		if err != nil {
			return nil, err
		}
		out[sh.Name] = flags
	}
	return out, nil
}

func decodeZipXML(f *zip.File, dst any) error {
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer func() {
		_ = rc.Close()
	}()
	return xml.NewDecoder(rc).Decode(dst)
}

func scanWorksheetFlags(f *zip.File) (map[string]xmlCellFlag, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer func() {
		_ = rc.Close()
	}()

	flags := make(map[string]xmlCellFlag)
	dec := xml.NewDecoder(rc)
	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, err
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "c" {
			continue
		}

		type xmlCell struct {
			Ref     string  `xml:"r,attr"`
			Type    string  `xml:"t,attr"`
			Formula *string `xml:"f"`
			Value   *string `xml:"v"`
		}
		var c xmlCell
		if err := dec.DecodeElement(&c, &se); err != nil {
			return nil, err
		}

		col, row := splitCellRef(c.Ref)
		isErr := c.Type == "e"
		errText := ""
		if isErr && c.Value != nil {
			errText = strings.TrimSpace(*c.Value)
		}
		formulaNoCache := c.Formula != nil && (c.Value == nil || strings.TrimSpace(*c.Value) == "")

		if isErr || formulaNoCache {
			flags[c.Ref] = xmlCellFlag{
				row:            row,
				col:            col,
				isError:        isErr,
				errorText:      errText,
				formulaNoCache: formulaNoCache,
			}
		}
	}
	return flags, nil
}

func splitCellRef(ref string) (string, int) {
	idx := 0
	for idx < len(ref) && ((ref[idx] >= 'A' && ref[idx] <= 'Z') || (ref[idx] >= 'a' && ref[idx] <= 'z')) {
		idx++
	}
	col := strings.ToUpper(ref[:idx])
	row := 0
	for i := idx; i < len(ref); i++ {
		if ref[i] >= '0' && ref[i] <= '9' {
			row = row*10 + int(ref[i]-'0')
		}
	}
	return col, row
}

func isExcelErrorValue(val string) bool {
	switch strings.ToUpper(strings.TrimSpace(val)) {
	case "#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NUM!", "#NULL!":
		return true
	default:
		return false
	}
}

// RetryWithBackoff menjalankan operasi I/O (mis. Google Sheets API) dengan exponential backoff + jitter.
func RetryWithBackoff(ctx context.Context, maxAttempts int, baseDelay time.Duration, fn func(context.Context) error) error {
	if maxAttempts < 1 {
		maxAttempts = 1
	}
	var lastErr error
	delay := baseDelay
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := fn(ctx); err == nil {
			return nil
		} else {
			lastErr = err
		}
		if attempt == maxAttempts {
			break
		}

		jitter := cryptoJitter(delay / 2)
		timer := time.NewTimer(delay + jitter)
		select {
		case <-ctx.Done():
			timer.Stop()
			return ctx.Err()
		case <-timer.C:
		}
		delay *= 2
	}
	return lastErr
}

func cryptoJitter(max time.Duration) time.Duration {
	if max <= 0 {
		return 0
	}
	maxMs := max.Milliseconds()
	if maxMs <= 0 {
		return 0
	}
	n, err := rand.Int(rand.Reader, big.NewInt(maxMs))
	if err != nil {
		return 0
	}
	return time.Duration(n.Int64()) * time.Millisecond
}
