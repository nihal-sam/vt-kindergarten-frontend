import type { SchoolClass, Section } from '../types/school';

export function buildCsvBlob(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): Blob {
  const escapeCell = (value: string | number | boolean | null | undefined): string => {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];

  return new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const blob = buildCsvBlob(headers, rows);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ParsedStudentCsvRow {
  rowNumber: number;
  rollNo: string;
  name: string;
  className: string;
  sectionName: string;
  guardianName: string;
  guardianPhone: string;
  resolvedSectionId: number | null;
  error: string | null;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseStudentCsv(
  csvText: string,
  classes: SchoolClass[],
  sections: Section[]
): ParsedStudentCsvRow[] {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) return [];

  const firstCells = splitCsvLine(rawLines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.some((c) => c.includes('name')) ||
    firstCells.some((c) => c.includes('roll')) ||
    firstCells.some((c) => c.includes('class'));

  const dataLines = hasHeader ? rawLines.slice(1) : rawLines;

  return dataLines.map((line, idx) => {
    const cells = splitCsvLine(line);
    const [
      rollNo = '',
      name = '',
      className = '',
      sectionName = '',
      guardianName = '',
      guardianPhone = '',
    ] = cells;

    let error: string | null = null;
    let resolvedSectionId: number | null = null;

    if (!rollNo) error = 'Missing roll number';
    else if (!name) error = 'Missing student name';
    else if (!className || !sectionName) error = 'Missing class or section';
    else {
      const matchedClass = classes.find(
        (c) => c.name.toLowerCase() === className.toLowerCase()
      );
      if (!matchedClass) {
        error = `Unknown class "${className}"`;
      } else {
        const matchedSection = sections.find(
          (s) =>
            s.classId === matchedClass.id &&
            s.name.toLowerCase() === sectionName.toLowerCase()
        );
        if (!matchedSection) {
          error = `Unknown section "${sectionName}" in ${matchedClass.name}`;
        } else {
          resolvedSectionId = matchedSection.id;
        }
      }
    }

    if (!error && (!guardianName || !guardianPhone)) {
      error = 'Missing guardian name or phone';
    }

    return {
      rowNumber: idx + (hasHeader ? 2 : 1),
      rollNo,
      name,
      className,
      sectionName,
      guardianName,
      guardianPhone,
      resolvedSectionId,
      error,
    };
  });
}

export const SAMPLE_STUDENT_CSV = `Roll No,Student Name,Class,Section,Guardian Name,Guardian Phone
VT-N-09,Ananya Nair,Nursery,A,Deepak Nair,+1 555-204-8812
VT-L-11,Kabir Malhotra,LKG,A,Ritu Malhotra,+1 555-309-1144
VT-U-12,Zara Thomas,UKG,B,Samuel Thomas,+1 555-772-9031
VT-P-08,Ishaan Kulkarni,Prep,A,Meera Kulkarni,+1 555-612-4490`;
