import * as XLSX from 'xlsx';

export const MAX_LEAD_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_LEAD_ROWS = 5000;
export const SUPPORTED_LEAD_EXTENSIONS = ['.csv', '.xlsx', '.xls'] as const;

export interface ParsedLeadFile {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
}

function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot === -1 ? '' : fileName.slice(dot).toLowerCase();
}

function detectCsvDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;

  if (tabCount > commaCount && tabCount > semiCount) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function cellToString(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return '';

  // الأرقام النصية كما هي
  if (cell.t === 's') {
    return String(cell.v).replace(/^\uFEFF/, '').trim();
  }

  // الحفاظ على الأرقام الصحيحة الطويلة (مثل أرقام الهواتف المخزنة كأرقام في Excel)
  // لتفادي تحولها إلى صيغة علمية مثل 2.01012E+11
  if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    if (Number.isInteger(cell.v) && Math.abs(cell.v) >= 1e7) {
      return String(cell.v);
    }
    if (typeof cell.w === 'string' && cell.w.trim() && !/[eE][+-]?\d+/.test(cell.w)) {
      return cell.w.trim();
    }
    return String(cell.v);
  }

  if (cell.t === 'b') {
    return cell.v ? 'true' : 'false';
  }

  if (typeof cell.w === 'string' && cell.w.trim()) {
    return cell.w.trim();
  }

  return String(cell.v).trim();
}

function extractSheetData(sheet: XLSX.WorkSheet): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const ref = sheet['!ref'];
  if (!ref) {
    return { headers: [], rows: [] };
  }

  const range = XLSX.utils.decode_range(ref);
  const rawMatrix: string[][] = [];

  for (let r = range.s.r; r <= range.e.r; r++) {
    const rowArr: string[] = [];
    let hasValue = false;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const val = cellToString(sheet[addr] as XLSX.CellObject | undefined);
      if (val) hasValue = true;
      rowArr.push(val);
    }
    if (hasValue) {
      rawMatrix.push(rowArr);
    }
  }

  if (rawMatrix.length < 2) {
    return { headers: rawMatrix[0] || [], rows: [] };
  }

  const headerRow = rawMatrix[0];
  const dataRows = rawMatrix.slice(1);

  // إزالة الأعمدة الفارغة بالكامل (عنوان فارغ + كل القيم فارغة)
  const activeColIndices: number[] = [];
  const colCount = headerRow.length;

  for (let c = 0; c < colCount; c++) {
    const headerVal = (headerRow[c] || '').trim();
    const anyCell = dataRows.some((row) => (row[c] || '').trim().length > 0);
    if (headerVal || anyCell) {
      activeColIndices.push(c);
    }
  }

  // توليد عناوين فريدة ونظيفة
  const seenHeaders = new Map<string, number>();
  const headers = activeColIndices.map((colIdx, i) => {
    const base = (headerRow[colIdx] || '').replace(/^\uFEFF/, '').trim() || `عمود ${i + 1}`;
    const count = seenHeaders.get(base) || 0;
    seenHeaders.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });

  const rows: Record<string, string>[] = [];
  for (const rawRow of dataRows) {
    const obj: Record<string, string> = {};
    let hasNonEmpty = false;
    activeColIndices.forEach((colIdx, i) => {
      const val = (rawRow[colIdx] || '').trim();
      if (val) hasNonEmpty = true;
      obj[headers[i]] = val;
    });
    if (hasNonEmpty) {
      rows.push(obj);
    }
  }

  return { headers, rows };
}

/**
 * قراءة ملف CSV أو Excel على جهاز المستخدم مع دعم UTF-8 للعربية والحفاظ على أصفار أرقام الهواتف
 */
export async function parseLeadFile(file: File): Promise<ParsedLeadFile> {
  if (!file) {
    throw new Error('يرجى اختيار ملف لرفعه');
  }

  const ext = getFileExtension(file.name);
  if (!SUPPORTED_LEAD_EXTENSIONS.includes(ext as (typeof SUPPORTED_LEAD_EXTENSIONS)[number])) {
    throw new Error('صيغة الملف غير مدعومة. الصيغ المقبولة هي: CSV, XLSX, XLS');
  }

  if (file.size === 0) {
    throw new Error('الملف المختار فارغ');
  }

  if (file.size > MAX_LEAD_FILE_SIZE_BYTES) {
    throw new Error('حجم الملف يتجاوز الحد الأقصى المسموح به (10 ميجابايت)');
  }

  let workbook: XLSX.WorkBook;
  try {
    const buffer = await file.arrayBuffer();

    if (ext === '.csv') {
      const decoder = new TextDecoder('utf-8');
      const rawText = decoder.decode(buffer).replace(/^\uFEFF/, '');
      const delimiter = detectCsvDelimiter(rawText);
      workbook = XLSX.read(rawText, {
        type: 'string',
        raw: true,
        FS: delimiter,
      });
    } else {
      workbook = XLSX.read(buffer, {
        type: 'array',
        cellDates: false,
      });
    }
  } catch {
    throw new Error('تعذر قراءة الملف. تأكد من سلامة الملف وأنه بصيغة CSV (UTF-8) أو Excel صحيحة');
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('الملف لا يحتوي على أي أوراق بيانات');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const { headers, rows } = extractSheetData(sheet);

  if (headers.length === 0) {
    throw new Error('لم يتم العثور على صف عناوين الأعمدة داخل الملف');
  }

  if (rows.length === 0) {
    throw new Error('الملف لا يحتوي على أي صفوف بيانات تحت صف العناوين');
  }

  if (rows.length > MAX_LEAD_ROWS) {
    throw new Error(
      `عدد الصفوف (${rows.length.toLocaleString('ar-EG')}) يتجاوز الحد الأقصى للدفعة الواحدة (${MAX_LEAD_ROWS.toLocaleString('ar-EG')} ليد). يرجى تقسيم الملف إلى دفعات أصغر.`
    );
  }

  return {
    fileName: file.name,
    headers,
    rows,
    totalRows: rows.length,
  };
}
