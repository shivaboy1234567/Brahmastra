import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  AttachedFilePayload,
  ExtractedFileChunk,
} from '../types/chat.ts';
import {
  buildFilePayloadFromText,
  computeTabularStats,
  extractKeywords,
  formatFileSize,
  getFileCategory,
  getFileExtension,
  inspectBinarySignature,
  isSupportedDocumentExtension,
  isSupportedExtension,
  MAX_CHARS_PER_FILE,
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_MESSAGE,
  MAX_TOTAL_ATTACHMENT_CHARS,
  sanitizeFileName,
  summarizeFileStructure,
} from '../lib/fileUpload.ts';

const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_ENTRY_BYTES = 10 * 1024 * 1024; // 10 MB per single XML/entry
const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB cumulative guard
const MAX_ZIP_COMPRESSION_RATIO = 120;
const MAX_PDF_PAGES = 80;
const MAX_XLSX_SHEETS = 20;
const MAX_XLSX_ROWS_PER_SHEET = 1500;
const MAX_XLSX_COLS_PER_SHEET = 60;
const MAX_PPTX_SLIDES = 60;
const PARSE_TIMEOUT_MS = 12_000;

export interface ServerRawFileInput {
  id?: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  base64Data?: string;
  content?: string;
}

export type ServerFileParseResult =
  | { ok: true; file: AttachedFilePayload; warnings: string[] }
  | { ok: false; error: string; fileName: string };

const orderedXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  preserveOrder: true,
  trimValues: false,
  processEntities: true,
  htmlEntities: false,
});

const standardXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: false,
  processEntities: true,
  htmlEntities: false,
});

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    timer.unref?.();
    promise.then(
      val => {
        clearTimeout(timer);
        resolve(val);
      },
      err => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isUnsafeArchivePath(entryName: string): boolean {
  if (!entryName || entryName.includes('\u0000')) return true;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return true;
  if (/^[a-zA-Z]:/.test(entryName)) return true;
  const parts = entryName.split(/[\\/]/);
  return parts.some(p => p === '..');
}

interface SafeZipContext {
  zip: JSZip;
  warnings: string[];
  hasEntry: (name: string) => boolean;
  readText: (name: string) => Promise<string | null>;
}

/**
 * Loads an OpenXML ZIP archive with strict path traversal, entry count,
 * declared size, compression-ratio, and runtime decompressed-byte protections.
 */
async function openSafeZipArchive(buffer: Buffer, fileName: string): Promise<SafeZipContext> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  } catch {
    throw new Error(`"${fileName}" is corrupted or not a valid OpenXML ZIP archive.`);
  }

  const entryNames = Object.keys(zip.files);
  if (entryNames.length === 0) {
    throw new Error(`"${fileName}" contains an empty archive.`);
  }
  if (entryNames.length > MAX_ZIP_ENTRIES) {
    throw new Error(
      `"${fileName}" contains ${entryNames.length} archive entries, exceeding the ${MAX_ZIP_ENTRIES} entry security limit.`
    );
  }

  let declaredTotalUncompressed = 0;
  const warnings: string[] = [];
  let hasMacros = false;

  for (const name of entryNames) {
    if (isUnsafeArchivePath(name)) {
      throw new Error(`Security check blocked "${fileName}": unsafe archive path "${name}".`);
    }

    const entry = zip.files[name];
    if (entry.dir) continue;

    if (/(^|\/)vbaProject\.bin$/i.test(name)) {
      hasMacros = true;
    }

    const internalData = (entry as unknown as {
      _data?: { compressedSize?: number; uncompressedSize?: number };
    })._data;
    const declaredUncompressed = Number(internalData?.uncompressedSize || 0);
    const declaredCompressed = Math.max(1, Number(internalData?.compressedSize || 1));

    if (declaredUncompressed > MAX_ZIP_ENTRY_BYTES) {
      throw new Error(
        `Security check blocked "${fileName}": entry "${name}" exceeds the ${formatFileSize(MAX_ZIP_ENTRY_BYTES)} uncompressed limit.`
      );
    }

    if (
      declaredUncompressed > 256 * 1024 &&
      declaredUncompressed / declaredCompressed > MAX_ZIP_COMPRESSION_RATIO
    ) {
      throw new Error(
        `Security check blocked "${fileName}": suspicious compression ratio in "${name}" (possible ZIP bomb).`
      );
    }

    declaredTotalUncompressed += Math.max(0, declaredUncompressed);
    if (declaredTotalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error(
        `Security check blocked "${fileName}": total uncompressed archive size exceeds ${formatFileSize(MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES)}.`
      );
    }
  }

  if (hasMacros) {
    warnings.push('Embedded VBA macro payload detected and ignored (never executed).');
  }

  let actualDecompressedBytes = 0;
  const decoder = new TextDecoder('utf-8', { fatal: false });

  return {
    zip,
    warnings,
    hasEntry: (name: string) => Boolean(zip.file(name)),
    readText: async (name: string) => {
      const file = zip.file(name);
      if (!file) return null;
      const bytes = await file.async('uint8array');
      if (bytes.byteLength > MAX_ZIP_ENTRY_BYTES) {
        throw new Error(
          `Security check blocked "${fileName}": decompressed entry "${name}" exceeded ${formatFileSize(MAX_ZIP_ENTRY_BYTES)}.`
        );
      }
      actualDecompressedBytes += bytes.byteLength;
      if (actualDecompressedBytes > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error(
          `Security check blocked "${fileName}": cumulative decompressed size exceeded ${formatFileSize(MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES)}.`
        );
      }
      return decoder.decode(bytes);
    },
  };
}

function collectOrderedNodeText(nodes: unknown, options: { includeBreaks?: boolean } = {}): string {
  if (!Array.isArray(nodes)) return '';
  let out = '';
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const rec = node as Record<string, unknown>;
    if ('#text' in rec && (typeof rec['#text'] === 'string' || typeof rec['#text'] === 'number')) {
      out += String(rec['#text']);
      continue;
    }

    for (const key of Object.keys(rec)) {
      if (key === ':@') continue;
      if (key === 'w:tab' || key === 'a:tab') {
        out += '\t';
      } else if (key === 'w:br' || key === 'a:br' || key === 'w:cr') {
        out += options.includeBreaks ? '\n' : ' ';
      } else {
        out += collectOrderedNodeText(rec[key], options);
      }
    }
  }
  return out;
}

function findChildNodes(nodeChildren: unknown, tagName: string): Record<string, unknown>[] {
  if (!Array.isArray(nodeChildren)) return [];
  const matches: Record<string, unknown>[] = [];
  for (const child of nodeChildren) {
    if (child && typeof child === 'object' && tagName in child) {
      matches.push(child as Record<string, unknown>);
    }
  }
  return matches;
}

function extractDocxHeadingLevel(paragraphChildren: unknown): number | null {
  const pPrList = findChildNodes(paragraphChildren, 'w:pPr');
  for (const pPr of pPrList) {
    const pPrKids = pPr['w:pPr'];
    const styles = findChildNodes(pPrKids, 'w:pStyle');
    for (const s of styles) {
      const attrs = s[':@'] as Record<string, unknown> | undefined;
      const val = typeof attrs?.['@_w:val'] === 'string' ? attrs['@_w:val'] : '';
      if (/^Title$/i.test(val)) return 1;
      if (/^Subtitle$/i.test(val)) return 2;
      const hMatch = val.match(/^Heading\s*([1-6])$/i);
      if (hMatch) return Number(hMatch[1]);
    }

    const outlines = findChildNodes(pPrKids, 'w:outlineLvl');
    for (const o of outlines) {
      const attrs = o[':@'] as Record<string, unknown> | undefined;
      const lvl = Number(attrs?.['@_w:val']);
      if (Number.isInteger(lvl) && lvl >= 0 && lvl <= 5) {
        return lvl + 1;
      }
    }
  }
  return null;
}

function hasDocxListBullet(paragraphChildren: unknown): boolean {
  const pPrList = findChildNodes(paragraphChildren, 'w:pPr');
  return pPrList.some(pPr => findChildNodes(pPr['w:pPr'], 'w:numPr').length > 0);
}

function extractDocxTableMarkdown(tblChildren: unknown): string {
  const rows = findChildNodes(tblChildren, 'w:tr');
  if (rows.length === 0) return '';

  const tableRows: string[][] = [];
  for (const row of rows.slice(0, 200)) {
    const cells = findChildNodes(row['w:tr'], 'w:tc');
    const rowValues: string[] = [];
    for (const cell of cells) {
      const paras = findChildNodes(cell['w:tc'], 'w:p');
      const cellText = paras
        .map(p => collectOrderedNodeText(p['w:p']).trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\|/g, '\\|')
        .replace(/\s+/g, ' ');
      rowValues.push(cellText);
    }
    if (rowValues.length > 0) {
      tableRows.push(rowValues);
    }
  }

  if (tableRows.length === 0) return '';
  const colCount = Math.max(...tableRows.map(r => r.length));
  const normalizeRow = (r: string[]) =>
    `| ${Array.from({ length: colCount }, (_, i) => r[i] ?? '').join(' | ')} |`;

  const lines = [normalizeRow(tableRows[0])];
  if (tableRows.length > 1) {
    lines.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`);
    for (const r of tableRows.slice(1)) {
      lines.push(normalizeRow(r));
    }
  }
  return lines.join('\n');
}

async function extractDocxDocument(
  buffer: Buffer,
  fileName: string,
  sizeBytes: number,
  mimeType: string,
  id?: string
): Promise<ServerFileParseResult> {
  const safeZip = await openSafeZipArchive(buffer, fileName);
  if (!safeZip.hasEntry('[Content_Types].xml') || !safeZip.hasEntry('word/document.xml')) {
    return {
      ok: false,
      fileName,
      error: `"${fileName}" does not contain valid Word document structure (missing word/document.xml).`,
    };
  }

  const docXml = await safeZip.readText('word/document.xml');
  if (!docXml) {
    return { ok: false, fileName, error: `Could not read body content from "${fileName}".` };
  }

  let parsed: unknown;
  try {
    parsed = orderedXmlParser.parse(docXml);
  } catch {
    return { ok: false, fileName, error: `"${fileName}" contains malformed XML and could not be parsed.` };
  }

  const docNodes = findChildNodes(parsed, 'w:document');
  const bodyNodes = docNodes.length > 0 ? findChildNodes(docNodes[0]['w:document'], 'w:body') : [];
  const bodyChildren = bodyNodes.length > 0 ? bodyNodes[0]['w:body'] : [];

  if (!Array.isArray(bodyChildren)) {
    return { ok: false, fileName, error: `Could not locate readable body sections inside "${fileName}".` };
  }

  const headings: string[] = [];
  const chunks: ExtractedFileChunk[] = [];
  let currentHeading = 'Document Overview';
  let currentLines: string[] = [];

  const flushSection = () => {
    const body = currentLines.join('\n').trim();
    if (!body) return;
    const isDefault = currentHeading === 'Document Overview' && headings.length === 0;
    const sourceRef = isDefault
      ? `${fileName} — Section ${chunks.length + 1}`
      : `${fileName} — Heading: ${currentHeading}`;
    chunks.push({
      id: `chunk_${chunks.length + 1}`,
      sourceRef,
      title: isDefault ? `Section ${chunks.length + 1}` : currentHeading,
      index: chunks.length,
      text: body.slice(0, 6000),
      charCount: Math.min(body.length, 6000),
      keywords: extractKeywords(body),
    });
    currentLines = [];
  };

  for (const child of bodyChildren) {
    if (!child || typeof child !== 'object') continue;
    const rec = child as Record<string, unknown>;

    if ('w:p' in rec) {
      const pKids = rec['w:p'];
      const text = collectOrderedNodeText(pKids, { includeBreaks: true }).trim();
      if (!text) continue;

      const headingLvl = extractDocxHeadingLevel(pKids);
      if (headingLvl !== null) {
        flushSection();
        currentHeading = text.replace(/\s+/g, ' ').slice(0, 120);
        headings.push(currentHeading);
        currentLines.push(`${'#'.repeat(headingLvl)} ${currentHeading}`);
      } else if (hasDocxListBullet(pKids)) {
        currentLines.push(`- ${text}`);
      } else {
        currentLines.push(text);
      }
    } else if ('w:tbl' in rec) {
      const mdTable = extractDocxTableMarkdown(rec['w:tbl']);
      if (mdTable) {
        currentLines.push(mdTable);
      }
    }
  }
  flushSection();

  if (chunks.length === 0) {
    return {
      ok: false,
      fileName,
      error: `No readable text was found inside Word document "${fileName}".`,
    };
  }

  const combinedText = chunks.map(c => `[${c.sourceRef}]\n${c.text}`).join('\n\n');
  const truncated = combinedText.length > MAX_CHARS_PER_FILE;
  const content = truncated ? combinedText.slice(0, MAX_CHARS_PER_FILE) : combinedText;
  const lineCount = combinedText.split('\n').length;

  const filePayload: AttachedFilePayload = {
    id: id || `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: fileName,
    extension: '.docx',
    mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes,
    sizeLabel: formatFileSize(sizeBytes),
    category: 'document',
    content,
    lineCount,
    truncated,
    ...(truncated
      ? {
          partialNote: `Included primary outline sections; full document contains ${chunks.length} sections indexed for targeted lookup.`,
        }
      : {}),
    metadata: {
      headings: headings.slice(0, 40),
      ...(safeZip.warnings.length > 0 ? { warnings: safeZip.warnings } : {}),
    },
    chunks,
  };
  filePayload.structureSummary = summarizeFileStructure(filePayload);

  return { ok: true, file: filePayload, warnings: safeZip.warnings };
}

function excelColRefToIndex(ref: string): number {
  const lettersMatch = ref.match(/^([A-Z]+)/i);
  if (!lettersMatch) return -1;
  const letters = lettersMatch[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function formatExcelSerialDate(serial: number): string {
  // Excel 1900 epoch with leap-year bug adjustment
  const utcDays = serial > 59 ? serial - 25569 : serial - 25568;
  const ms = Math.round(utcDays * 86_400_000);
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return String(serial);
  return date.toISOString().slice(0, 10);
}

function isExcelDateFmtCode(code: string): boolean {
  const stripped = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  return /[ymd]|h:m|m\/d|d\/m/.test(stripped);
}

function extractInlineTextFromSi(si: any): string {
  if (!si || typeof si !== 'object') return typeof si === 'string' ? si : '';
  if (typeof si.t === 'string' || typeof si.t === 'number') return String(si.t);
  if (si.t && typeof si.t === 'object' && '#text' in si.t) return String(si.t['#text']);
  if (Array.isArray(si.r)) {
    return si.r
      .map((run: any) => {
        if (!run) return '';
        if (typeof run.t === 'string' || typeof run.t === 'number') return String(run.t);
        if (run.t && typeof run.t === 'object' && '#text' in run.t) return String(run.t['#text']);
        return '';
      })
      .join('');
  }
  if (si.r && typeof si.r === 'object') {
    const t = si.r.t;
    if (typeof t === 'string' || typeof t === 'number') return String(t);
    if (t && typeof t === 'object' && '#text' in t) return String(t['#text']);
  }
  return '';
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

async function extractXlsxDocument(
  buffer: Buffer,
  fileName: string,
  sizeBytes: number,
  mimeType: string,
  id?: string
): Promise<ServerFileParseResult> {
  const safeZip = await openSafeZipArchive(buffer, fileName);
  if (!safeZip.hasEntry('[Content_Types].xml') || !safeZip.hasEntry('xl/workbook.xml')) {
    return {
      ok: false,
      fileName,
      error: `"${fileName}" is not a valid Excel OpenXML workbook (missing xl/workbook.xml).`,
    };
  }

  const workbookXml = await safeZip.readText('xl/workbook.xml');
  if (!workbookXml) {
    return { ok: false, fileName, error: `Could not read workbook structure from "${fileName}".` };
  }

  let workbookObj: any;
  try {
    workbookObj = standardXmlParser.parse(workbookXml);
  } catch {
    return { ok: false, fileName, error: `"${fileName}" contains malformed workbook XML.` };
  }

  // Shared strings table
  const sharedStrings: string[] = [];
  const sharedStringsXml = await safeZip.readText('xl/sharedStrings.xml');
  if (sharedStringsXml) {
    try {
      const sstObj = standardXmlParser.parse(sharedStringsXml);
      const siItems = asArray(sstObj?.sst?.si);
      for (const si of siItems) {
        sharedStrings.push(extractInlineTextFromSi(si));
      }
    } catch {
      safeZip.warnings.push('Could not parse sharedStrings.xml cleanly; falling back to inline values.');
    }
  }

  // Date style indices
  const dateStyleIndices = new Set<number>();
  const stylesXml = await safeZip.readText('xl/styles.xml');
  if (stylesXml) {
    try {
      const stylesObj = standardXmlParser.parse(stylesXml);
      const customFmts = new Map<number, string>();
      for (const nf of asArray(stylesObj?.styleSheet?.numFmts?.numFmt)) {
        const idNum = Number(nf?.['@_numFmtId']);
        const code = String(nf?.['@_formatCode'] || '');
        if (Number.isFinite(idNum) && code) customFmts.set(idNum, code);
      }
      const xfs = asArray(stylesObj?.styleSheet?.cellXfs?.xf);
      xfs.forEach((xf: any, idx: number) => {
        const numFmtId = Number(xf?.['@_numFmtId']);
        if (
          (numFmtId >= 14 && numFmtId <= 22) ||
          (numFmtId >= 45 && numFmtId <= 47) ||
          (customFmts.has(numFmtId) && isExcelDateFmtCode(customFmts.get(numFmtId)!))
        ) {
          dateStyleIndices.add(idx);
        }
      });
    } catch {
      // Ignore styles parsing issues silently; numeric cells still render accurately
    }
  }

  // Relationships rId -> worksheet path
  const relMap = new Map<string, string>();
  const relsXml = await safeZip.readText('xl/_rels/workbook.xml.rels');
  if (relsXml) {
    try {
      const relsObj = standardXmlParser.parse(relsXml);
      for (const rel of asArray(relsObj?.Relationships?.Relationship)) {
        const rId = String(rel?.['@_Id'] || '');
        const target = String(rel?.['@_Target'] || '').replace(/^\/+/, '');
        if (rId && target) {
          const normalized = target.startsWith('xl/') ? target : `xl/${target.replace(/^\.\//, '')}`;
          relMap.set(rId, normalized);
        }
      }
    } catch {
      // Fallback handled below
    }
  }

  const rawSheets = asArray(workbookObj?.workbook?.sheets?.sheet);
  if (rawSheets.length === 0) {
    return { ok: false, fileName, error: `No sheets were found inside "${fileName}".` };
  }

  const sheetNames: string[] = [];
  const allStatsParts: string[] = [];
  const chunks: ExtractedFileChunk[] = [];
  const skippedSheetNotes: string[] = [];

  for (let sIdx = 0; sIdx < Math.min(rawSheets.length, MAX_XLSX_SHEETS); sIdx++) {
    const sheetMeta = rawSheets[sIdx];
    const sheetName = String(sheetMeta?.['@_name'] || `Sheet${sIdx + 1}`);
    const rId = String(sheetMeta?.['@_r:id'] || '');
    const sheetPath = relMap.get(rId) || `xl/worksheets/sheet${sIdx + 1}.xml`;
    sheetNames.push(sheetName);

    const sheetXml = await safeZip.readText(sheetPath);
    if (!sheetXml) continue;

    let sheetObj: any;
    try {
      sheetObj = standardXmlParser.parse(sheetXml);
    } catch {
      safeZip.warnings.push(`Sheet "${sheetName}" contained malformed XML and was skipped.`);
      continue;
    }

    const rowNodes = asArray(sheetObj?.worksheet?.sheetData?.row);
    const parsedRows: string[][] = [];
    let maxColSeen = 0;
    let totalRowsTruncated = false;

    for (let rIdx = 0; rIdx < rowNodes.length; rIdx++) {
      if (parsedRows.length >= MAX_XLSX_ROWS_PER_SHEET) {
        totalRowsTruncated = true;
        break;
      }

      const rowNode = rowNodes[rIdx];
      const cellNodes = asArray(rowNode?.c);
      const rowArray: string[] = [];
      let fallbackCol = 0;

      for (const cell of cellNodes) {
        const ref = typeof cell?.['@_r'] === 'string' ? cell['@_r'] : '';
        const colIdx = ref ? excelColRefToIndex(ref) : fallbackCol;
        fallbackCol = colIdx + 1;
        if (colIdx < 0 || colIdx >= MAX_XLSX_COLS_PER_SHEET) continue;
        if (colIdx + 1 > maxColSeen) maxColSeen = colIdx + 1;

        const cellType = typeof cell?.['@_t'] === 'string' ? cell['@_t'] : '';
        const styleIdx = Number(cell?.['@_s']);
        const rawVal =
          cell?.v !== undefined && cell?.v !== null
            ? typeof cell.v === 'object' && '#text' in cell.v
              ? String(cell.v['#text'])
              : String(cell.v)
            : '';

        let cellValue = '';
        if (cellType === 's') {
          const strIdx = Number(rawVal);
          cellValue = Number.isInteger(strIdx) && strIdx >= 0 && strIdx < sharedStrings.length
            ? sharedStrings[strIdx]
            : rawVal;
        } else if (cellType === 'inlineStr') {
          cellValue = extractInlineTextFromSi(cell.is);
        } else if (cellType === 'b') {
          cellValue = rawVal === '1' || rawVal.toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
        } else if (cellType === 'str' || cellType === 'e') {
          cellValue = rawVal;
        } else if (rawVal !== '' && Number.isInteger(styleIdx) && dateStyleIndices.has(styleIdx)) {
          const num = Number(rawVal);
          cellValue = Number.isFinite(num) && num > 100 && num < 200000 ? formatExcelSerialDate(num) : rawVal;
        } else {
          cellValue = rawVal;
        }

        rowArray[colIdx] = cellValue.replace(/\r?\n/g, ' ').trim();
      }

      if (rowArray.some(v => v && v.length > 0)) {
        parsedRows.push(rowArray);
      }
    }

    if (parsedRows.length === 0) {
      chunks.push({
        id: `chunk_${chunks.length + 1}`,
        sourceRef: `${fileName} — Sheet: ${sheetName}`,
        title: `Sheet: ${sheetName}`,
        index: chunks.length,
        text: `Sheet "${sheetName}" is empty (0 non-empty rows).`,
        charCount: 40,
        keywords: [sheetName.toLowerCase()],
      });
      continue;
    }

    const colCount = Math.max(1, maxColSeen, ...parsedRows.map(r => r.length));
    const headerRow = Array.from({ length: colCount }, (_, i) => parsedRows[0][i] || `Column_${i + 1}`);
    const dataRows = parsedRows.slice(1).map(r => Array.from({ length: colCount }, (_, i) => r[i] ?? ''));
    const stats = computeTabularStats(headerRow, dataRows);
    allStatsParts.push(`${sheetName}: ${stats.summaryText}`);

    const sheetHeaderNote = `Sheet: "${sheetName}" (${dataRows.length} data rows, ${colCount} columns)${totalRowsTruncated ? ` [truncated at ${MAX_XLSX_ROWS_PER_SHEET} rows]` : ''}\nColumns: ${headerRow.join(' | ')}\nStatistics: ${stats.summaryText}`;

    // Emit sheet rows cleanly in windows so large sheets stay query-retrievable
    const windowSize = 50;
    const totalWindows = Math.max(1, Math.ceil(Math.max(1, dataRows.length) / windowSize));
    for (let w = 0; w < totalWindows; w++) {
      const start = w * windowSize;
      const end = Math.min(dataRows.length, start + windowSize);
      const slice = dataRows.slice(start, end);
      const formattedRows = slice.map(
        (r, idx) =>
          `Row ${start + idx + 2}: ${headerRow.map((h, cIdx) => `${h}=${r[cIdx] ?? ''}`).join(' | ')}`
      );
      const chunkBody = `${w === 0 ? `${sheetHeaderNote}\n` : `Sheet: "${sheetName}" (continued rows ${start + 2}–${end + 1})\nColumns: ${headerRow.join(' | ')}\n`}${formattedRows.join('\n')}`;
      chunks.push({
        id: `chunk_${chunks.length + 1}`,
        sourceRef: `${fileName} — Sheet: ${sheetName}`,
        title: totalWindows > 1 ? `Sheet: ${sheetName} (Rows ${start + 2}–${end + 1})` : `Sheet: ${sheetName}`,
        index: chunks.length,
        text: chunkBody.slice(0, 6000),
        charCount: Math.min(chunkBody.length, 6000),
        keywords: extractKeywords(`${sheetName} ${headerRow.join(' ')} ${chunkBody}`),
      });
    }
  }

  if (rawSheets.length > MAX_XLSX_SHEETS) {
    skippedSheetNotes.push(
      `Workbook has ${rawSheets.length} sheets; extracted the first ${MAX_XLSX_SHEETS} sheets.`
    );
  }

  if (chunks.length === 0) {
    return {
      ok: false,
      fileName,
      error: `Could not extract worksheet data from "${fileName}".`,
    };
  }

  const combinedText = chunks.map(c => `[${c.sourceRef}]\n${c.text}`).join('\n\n');
  const truncated = combinedText.length > MAX_CHARS_PER_FILE || skippedSheetNotes.length > 0;
  const content = truncated ? combinedText.slice(0, MAX_CHARS_PER_FILE) : combinedText;
  const partialNote = [
    ...skippedSheetNotes,
    ...(combinedText.length > MAX_CHARS_PER_FILE
      ? [`Spreadsheet preview exceeds ${MAX_CHARS_PER_FILE.toLocaleString()} chars; all ${sheetNames.length} sheets are indexed across ${chunks.length} chunks.`]
      : []),
  ]
    .filter(Boolean)
    .join(' ');

  const filePayload: AttachedFilePayload = {
    id: id || `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: fileName,
    extension: '.xlsx',
    mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sizeBytes,
    sizeLabel: formatFileSize(sizeBytes),
    category: 'spreadsheet',
    content,
    lineCount: combinedText.split('\n').length,
    truncated,
    ...(partialNote ? { partialNote } : {}),
    metadata: {
      sheetNames,
      statsSummary: allStatsParts.slice(0, 6).join(' || '),
      ...(safeZip.warnings.length > 0 ? { warnings: safeZip.warnings } : {}),
    },
    chunks,
  };
  filePayload.structureSummary = summarizeFileStructure(filePayload);

  return { ok: true, file: filePayload, warnings: safeZip.warnings };
}

async function extractPptxDocument(
  buffer: Buffer,
  fileName: string,
  sizeBytes: number,
  mimeType: string,
  id?: string
): Promise<ServerFileParseResult> {
  const safeZip = await openSafeZipArchive(buffer, fileName);
  if (!safeZip.hasEntry('[Content_Types].xml') || !safeZip.hasEntry('ppt/presentation.xml')) {
    return {
      ok: false,
      fileName,
      error: `"${fileName}" is not a valid PowerPoint OpenXML presentation (missing ppt/presentation.xml).`,
    };
  }

  const slideFiles = Object.keys(safeZip.zip.files)
    .map(name => {
      const m = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? { name, slideNum: Number(m[1]) } : null;
    })
    .filter((x): x is { name: string; slideNum: number } => x !== null)
    .sort((a, b) => a.slideNum - b.slideNum);

  if (slideFiles.length === 0) {
    return {
      ok: false,
      fileName,
      error: `No slides found inside "${fileName}".`,
    };
  }

  const chunks: ExtractedFileChunk[] = [];
  const slideTitles: string[] = [];

  for (const s of slideFiles.slice(0, MAX_PPTX_SLIDES)) {
    const slideXml = await safeZip.readText(s.name);
    if (!slideXml) continue;

    let slideParsed: unknown;
    try {
      slideParsed = orderedXmlParser.parse(slideXml);
    } catch {
      safeZip.warnings.push(`Slide ${s.slideNum} XML was malformed and skipped.`);
      continue;
    }

    const paragraphMatches: string[] = [];
    const collectSlideParagraphs = (nodes: unknown) => {
      if (!Array.isArray(nodes)) return;
      for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;
        const rec = n as Record<string, unknown>;
        if ('a:p' in rec) {
          const line = collectOrderedNodeText(rec['a:p'], { includeBreaks: true }).trim();
          if (line) paragraphMatches.push(line);
        } else {
          for (const k of Object.keys(rec)) {
            if (k !== ':@') collectSlideParagraphs(rec[k]);
          }
        }
      }
    };
    collectSlideParagraphs(slideParsed);

    // Optional speaker notes matching slide index
    const notesPath = `ppt/notesSlides/notesSlide${s.slideNum}.xml`;
    let notesText = '';
    const notesXml = await safeZip.readText(notesPath);
    if (notesXml) {
      try {
        const notesParsed = orderedXmlParser.parse(notesXml);
        const notesLines: string[] = [];
        const collectNotes = (nodes: unknown) => {
          if (!Array.isArray(nodes)) return;
          for (const n of nodes) {
            if (!n || typeof n !== 'object') continue;
            const rec = n as Record<string, unknown>;
            if ('a:p' in rec) {
              const line = collectOrderedNodeText(rec['a:p'], { includeBreaks: true }).trim();
              if (line && !/^\d+$/.test(line)) notesLines.push(line);
            } else {
              for (const k of Object.keys(rec)) {
                if (k !== ':@') collectNotes(rec[k]);
              }
            }
          }
        };
        collectNotes(notesParsed);
        if (notesLines.length > 0) {
          notesText = `\nSpeaker Notes: ${notesLines.join(' ')}`;
        }
      } catch {
        // Ignore malformed optional notes
      }
    }

    const slideTitle = paragraphMatches[0]?.slice(0, 100) || `Slide ${s.slideNum}`;
    slideTitles.push(slideTitle);
    const body = paragraphMatches.length > 0
      ? `${paragraphMatches.join('\n')}${notesText}`
      : `[Empty slide text]${notesText}`;

    chunks.push({
      id: `chunk_${chunks.length + 1}`,
      sourceRef: `${fileName} — Slide ${s.slideNum}`,
      title: `Slide ${s.slideNum}: ${slideTitle}`,
      index: chunks.length,
      text: body.slice(0, 6000),
      charCount: Math.min(body.length, 6000),
      keywords: extractKeywords(body),
    });
  }

  if (chunks.length === 0) {
    return {
      ok: false,
      fileName,
      error: `No readable slide text was found in "${fileName}".`,
    };
  }

  const combinedText = chunks.map(c => `[${c.sourceRef}]\n${c.text}`).join('\n\n');
  const slideLimitExceeded = slideFiles.length > MAX_PPTX_SLIDES;
  const truncated = combinedText.length > MAX_CHARS_PER_FILE || slideLimitExceeded;
  const content = truncated ? combinedText.slice(0, MAX_CHARS_PER_FILE) : combinedText;
  const partialNote = slideLimitExceeded
    ? `Presentation has ${slideFiles.length} slides; extracted first ${MAX_PPTX_SLIDES} slides.`
    : undefined;

  const filePayload: AttachedFilePayload = {
    id: id || `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: fileName,
    extension: '.pptx',
    mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    sizeBytes,
    sizeLabel: formatFileSize(sizeBytes),
    category: 'presentation',
    content,
    lineCount: combinedText.split('\n').length,
    truncated,
    ...(partialNote ? { partialNote } : {}),
    metadata: {
      slideCount: slideFiles.length,
      headings: slideTitles.slice(0, 40),
      ...(safeZip.warnings.length > 0 ? { warnings: safeZip.warnings } : {}),
    },
    chunks,
  };
  filePayload.structureSummary = summarizeFileStructure(filePayload);

  return { ok: true, file: filePayload, warnings: safeZip.warnings };
}

function reconstructPdfPageLines(items: any[]): string {
  const positioned: Array<{ str: string; x: number; y: number; hasEOL?: boolean }> = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    positioned.push({
      str: item.str,
      x: Number(transform[4] || 0),
      y: Number(transform[5] || 0),
      hasEOL: Boolean(item.hasEOL),
    });
  }

  if (positioned.length === 0) return '';

  // Group into lines by vertical y proximity
  const lines: Array<{ y: number; tokens: Array<{ x: number; str: string }> }> = [];
  for (const tok of positioned) {
    if (!tok.str && !tok.hasEOL) continue;
    let bucket = lines.find(l => Math.abs(l.y - tok.y) <= 2.5);
    if (!bucket) {
      bucket = { y: tok.y, tokens: [] };
      lines.push(bucket);
    }
    if (tok.str) {
      bucket.tokens.push({ x: tok.x, str: tok.str });
    }
  }

  lines.sort((a, b) => b.y - a.y);
  return lines
    .map(l =>
      l.tokens
        .sort((a, b) => a.x - b.x)
        .map(t => t.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n');
}

async function extractPdfDocument(
  buffer: Buffer,
  fileName: string,
  sizeBytes: number,
  mimeType: string,
  id?: string
): Promise<ServerFileParseResult> {
  const warnings: string[] = [];
  let pdfDoc: any = null;

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: false,
      disableFontFace: true,
      verbosity: 0,
    });

    pdfDoc = await withTimeout(loadingTask.promise, PARSE_TIMEOUT_MS, `PDF parsing for "${fileName}"`);
    const totalPages = Number(pdfDoc.numPages || 0);
    if (totalPages === 0) {
      return { ok: false, fileName, error: `PDF "${fileName}" contains 0 pages.` };
    }

    const pagesToExtract = Math.min(totalPages, MAX_PDF_PAGES);
    if (totalPages > MAX_PDF_PAGES) {
      warnings.push(`PDF has ${totalPages} pages; extracted pages 1–${MAX_PDF_PAGES}.`);
    }

    const chunks: ExtractedFileChunk[] = [];
    for (let p = 1; p <= pagesToExtract; p++) {
      const page = await pdfDoc.getPage(p);
      try {
        const textContent = await page.getTextContent();
        const pageText = reconstructPdfPageLines(textContent?.items || []);
        if (pageText) {
          chunks.push({
            id: `page_${p}`,
            sourceRef: `${fileName} — Page ${p}`,
            title: `Page ${p}`,
            index: chunks.length,
            text: pageText.slice(0, 6000),
            charCount: Math.min(pageText.length, 6000),
            keywords: extractKeywords(pageText),
          });
        }
      } finally {
        page.cleanup?.();
      }
    }

    if (chunks.length === 0) {
      return {
        ok: false,
        fileName,
        error: `No selectable text was found in "${fileName}" (${totalPages} page${totalPages === 1 ? '' : 's'}). It may be a scanned image PDF without embedded text.`,
      };
    }

    const combinedText = chunks.map(c => `[${c.sourceRef}]\n${c.text}`).join('\n\n');
    const truncated = combinedText.length > MAX_CHARS_PER_FILE || totalPages > MAX_PDF_PAGES;
    const content = truncated ? combinedText.slice(0, MAX_CHARS_PER_FILE) : combinedText;
    const partialNote =
      totalPages > MAX_PDF_PAGES
        ? `PDF has ${totalPages} pages; extracted pages 1–${MAX_PDF_PAGES}.`
        : combinedText.length > MAX_CHARS_PER_FILE
        ? `PDF has ${totalPages} pages (${chunks.length} text pages); full pages are indexed in chunks for targeted follow-up retrieval.`
        : undefined;

    const filePayload: AttachedFilePayload = {
      id: id || `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: fileName,
      extension: '.pdf',
      mimeType: mimeType || 'application/pdf',
      sizeBytes,
      sizeLabel: formatFileSize(sizeBytes),
      category: 'document',
      content,
      lineCount: combinedText.split('\n').length,
      truncated,
      ...(partialNote ? { partialNote } : {}),
      metadata: {
        pageCount: totalPages,
        extractedPages: pagesToExtract,
        ...(warnings.length > 0 ? { warnings } : {}),
      },
      chunks,
    };
    filePayload.structureSummary = summarizeFileStructure(filePayload);

    return { ok: true, file: filePayload, warnings };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/password/i.test(msg)) {
      return {
        ok: false,
        fileName,
        error: `"${fileName}" is password-protected or encrypted and cannot be extracted.`,
      };
    }
    return {
      ok: false,
      fileName,
      error: `Could not extract PDF "${fileName}": ${msg || 'corrupted or invalid PDF structure.'}`,
    };
  } finally {
    try {
      await pdfDoc?.destroy?.();
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * Parses and validates a single raw uploaded file (either base64 binary or UTF-8 text).
 * Checks file size, extension, actual binary magic bytes, ZIP safety, and format integrity.
 */
export async function parseUploadedFileOnServer(
  input: ServerRawFileInput
): Promise<ServerFileParseResult> {
  const cleanName = sanitizeFileName(input.name || 'untitled.txt');
  const ext = getFileExtension(cleanName);

  if (!isSupportedExtension(ext)) {
    const label = ext || 'unknown type';
    return {
      ok: false,
      fileName: cleanName,
      error: `Unsupported file "${cleanName}" (${label}). Supported formats: PDF, DOCX, XLSX, PPTX, TXT, MD, JSON, CSV, HTML, CSS, JS, TS, PY.`,
    };
  }

  if (isSupportedDocumentExtension(ext)) {
    let buffer: Buffer;
    if (typeof input.base64Data === 'string' && input.base64Data.length > 0) {
      // Strip optional data-URI prefix if provided
      const cleanB64 = input.base64Data.replace(/^data:[^;]+;base64,/i, '');
      buffer = Buffer.from(cleanB64, 'base64');
    } else if (typeof input.content === 'string' && input.content.length > 0) {
      return {
        ok: false,
        fileName: cleanName,
        error: `Document "${cleanName}" (${ext.toUpperCase()}) requires raw binary data for extraction.`,
      };
    } else {
      return {
        ok: false,
        fileName: cleanName,
        error: `Document "${cleanName}" is missing file data.`,
      };
    }

    const actualSize = buffer.byteLength;
    if (actualSize === 0) {
      return { ok: false, fileName: cleanName, error: `"${cleanName}" is empty (0 bytes).` };
    }
    if (actualSize > MAX_DOCUMENT_SIZE_BYTES) {
      return {
        ok: false,
        fileName: cleanName,
        error: `"${cleanName}" (${formatFileSize(actualSize)}) exceeds the ${formatFileSize(MAX_DOCUMENT_SIZE_BYTES)} binary document limit.`,
      };
    }

    const sigCheck = inspectBinarySignature(new Uint8Array(buffer), ext);
    if (!sigCheck.valid) {
      return {
        ok: false,
        fileName: cleanName,
        error: `"${cleanName}": ${sigCheck.reason}`,
      };
    }

    if (ext === '.pdf') {
      return extractPdfDocument(buffer, cleanName, actualSize, input.mimeType || 'application/pdf', input.id);
    }
    if (ext === '.docx') {
      return extractDocxDocument(buffer, cleanName, actualSize, input.mimeType || '', input.id);
    }
    if (ext === '.xlsx') {
      return extractXlsxDocument(buffer, cleanName, actualSize, input.mimeType || '', input.id);
    }
    if (ext === '.pptx') {
      return extractPptxDocument(buffer, cleanName, actualSize, input.mimeType || '', input.id);
    }
  }

  // Text / Code / CSV / JSON file
  let textContent = typeof input.content === 'string' ? input.content : '';
  let byteCount = typeof input.sizeBytes === 'number' ? input.sizeBytes : Buffer.byteLength(textContent, 'utf8');

  if (!textContent && typeof input.base64Data === 'string' && input.base64Data.length > 0) {
    const cleanB64 = input.base64Data.replace(/^data:[^;]+;base64,/i, '');
    const buf = Buffer.from(cleanB64, 'base64');
    byteCount = buf.byteLength;
    if (byteCount > MAX_FILE_SIZE_BYTES) {
      return {
        ok: false,
        fileName: cleanName,
        error: `"${cleanName}" (${formatFileSize(byteCount)}) exceeds the ${formatFileSize(MAX_FILE_SIZE_BYTES)} text/code file limit.`,
      };
    }
    const sigCheck = inspectBinarySignature(new Uint8Array(buf), ext);
    if (!sigCheck.valid) {
      return { ok: false, fileName: cleanName, error: `"${cleanName}": ${sigCheck.reason}` };
    }
    textContent = buf.toString('utf8');
  }

  const res = buildFilePayloadFromText({
    id: input.id,
    name: cleanName,
    mimeType: input.mimeType,
    sizeBytes: byteCount,
    rawText: textContent,
  });

  if (!res.ok) {
    return { ok: false, fileName: cleanName, error: res.error };
  }

  return { ok: true, file: res.file, warnings: [] };
}

/**
 * Parses and validates an array of mixed text/binary file uploads on the server,
 * enforcing per-message count limits and combined context budgets.
 */
export async function parseUploadedFilesBatch(rawFiles: unknown): Promise<{
  files: AttachedFilePayload[];
  errors: string[];
  warnings: string[];
}> {
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) {
    return { files: [], errors: [], warnings: [] };
  }

  const files: AttachedFilePayload[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  let totalChars = 0;

  for (const raw of rawFiles.slice(0, MAX_FILES_PER_MESSAGE)) {
    if (!raw || typeof raw !== 'object') {
      errors.push('Invalid file entry payload.');
      continue;
    }

    const rec = raw as Record<string, unknown>;
    const input: ServerRawFileInput = {
      id: typeof rec.id === 'string' ? rec.id : undefined,
      name: typeof rec.name === 'string' ? rec.name : '',
      mimeType: typeof rec.mimeType === 'string' ? rec.mimeType : undefined,
      sizeBytes: typeof rec.sizeBytes === 'number' ? rec.sizeBytes : undefined,
      base64Data: typeof rec.base64Data === 'string' ? rec.base64Data : undefined,
      content: typeof rec.content === 'string' ? rec.content : undefined,
    };

    const parsed = await parseUploadedFileOnServer(input);
    if (!parsed.ok) {
      errors.push(parsed.error);
      continue;
    }

    const remainingBudget = MAX_TOTAL_ATTACHMENT_CHARS - totalChars;
    if (remainingBudget <= 0) {
      errors.push(`Total attachment context budget (${MAX_TOTAL_ATTACHMENT_CHARS} chars) exceeded; skipped "${parsed.file.name}".`);
      continue;
    }

    if (parsed.file.content.length > remainingBudget) {
      parsed.file.content = parsed.file.content.slice(0, remainingBudget);
      parsed.file.truncated = true;
      parsed.file.partialNote =
        parsed.file.partialNote ||
        `Combined multi-file budget applied; relevant sections are preserved in ${parsed.file.chunks?.length || 1} indexed chunks.`;
    }

    totalChars += parsed.file.content.length;
    files.push(parsed.file);
    warnings.push(...parsed.warnings);
  }

  if (rawFiles.length > MAX_FILES_PER_MESSAGE) {
    errors.push(`Only the first ${MAX_FILES_PER_MESSAGE} files were processed (maximum ${MAX_FILES_PER_MESSAGE} per message).`);
  }

  return { files, errors, warnings };
}
