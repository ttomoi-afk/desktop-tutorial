// 議事録の Markdown を Word（A4・游ゴシック）にする。
//   node md2docx.js 入力.md 出力.docx
// 対応する書き方: # 表題 / ## 見出し / ### 小見出し / - 箇条書き（2字下げで1段深く）/ 1. 番号付き /
//                | 表 | / --- 区切り線 / **太字**。文書のタイトル（プロパティ）は # 表題 から取る。
const fs = require('fs');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType,
        ShadingType, BorderStyle, LevelFormat, AlignmentType, Footer, PageNumber } = require('docx');

const [, , src, dst] = process.argv;
if (!src || !dst) { console.error('usage: node md2docx.js in.md out.docx'); process.exit(1); }
const FONT = '游ゴシック';
const W = 9638; // A4・左右 1134 DXA 余白の本文幅
const lines = fs.readFileSync(src, 'utf-8').split('\n');
let title = '議事録';

function runs(text, base = {}) { // **太字** を太字の run に分ける
  const out = []; const re = /\*\*(.+?)\*\*/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    out.push(new TextRun({ text: m[1], bold: true, ...base }));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}

function colWidths(n) { // 1列目はやや狭く、残りを均等に。合計は必ず W
  if (n === 1) return [W];
  const first = Math.round(W / n * 0.8);
  const rest = Math.floor((W - first) / (n - 1));
  const ws = [first, ...Array(n - 1).fill(rest)];
  ws[n - 1] += W - ws.reduce((a, b) => a + b, 0);
  return ws;
}

const children = []; let numInst = 0, inNum = false, tableRows = [];
function flushTable() {
  if (!tableRows.length) return;
  const rows = tableRows.filter(r => !/^\|\s*:?-+/.test(r))
    .map(r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
  const n = Math.max(...rows.map(r => r.length));
  const widths = colWidths(n);
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFC7D1' };
  children.push(new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((cells, ri) => new TableRow({
      tableHeader: ri === 0,
      children: Array.from({ length: n }, (_, ci) => new TableCell({
        width: { size: widths[ci], type: WidthType.DXA },
        borders: { top: border, bottom: border, left: border, right: border },
        shading: ri === 0 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'E8EEF4' } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        children: [new Paragraph({ children: runs(cells[ci] || '', ri === 0 ? { bold: true } : {}), spacing: { before: 0, after: 0 } })],
      })),
    })),
  }));
  children.push(new Paragraph({ children: [], spacing: { before: 0, after: 120 } }));
  tableRows = [];
}

for (const raw of lines) {
  const line = raw.replace(/\s+$/, '');
  if (line.startsWith('|')) { tableRows.push(line); continue; } else flushTable();
  let m;
  if (!line.trim()) { inNum = false; continue; }
  if (line === '---') {
    children.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BFC7D1', space: 1 } }, spacing: { before: 60, after: 120 } }));
    inNum = false; continue;
  }
  if ((m = line.match(/^# (.+)/))) { title = m[1].replace(/\*\*/g, ''); children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: runs(m[1]) })); continue; }
  if ((m = line.match(/^## (.+)/))) { children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(m[1]) })); inNum = false; continue; }
  if ((m = line.match(/^#{3,} (.+)/))) { children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(m[1]) })); inNum = false; continue; }
  if ((m = line.match(/^(\s*)[-・] (.+)/))) {
    const lvl = Math.min(2, Math.floor(m[1].length / 2));
    children.push(new Paragraph({ numbering: { reference: 'bul', level: lvl }, children: runs(m[2]), spacing: { before: 0, after: 40 } }));
    continue;
  }
  if ((m = line.match(/^(\d+)\. (.+)/))) {
    if (!inNum) { numInst += 1; inNum = true; }
    children.push(new Paragraph({ numbering: { reference: 'num', level: 0, instance: numInst }, children: runs(m[2]), spacing: { before: 0, after: 60 } }));
    continue;
  }
  children.push(new Paragraph({ children: runs(line), spacing: { before: 0, after: 80 } }));
}
flushTable();

const H = (size, color) => ({ font: { ascii: FONT, eastAsia: FONT, hAnsi: FONT }, size, bold: true, color });
const doc = new Document({
  creator: 'Team Energy', title,
  styles: {
    default: { document: { run: { font: { ascii: FONT, eastAsia: FONT, hAnsi: FONT, cs: FONT }, size: 21 }, paragraph: { spacing: { line: 300 } } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: H(32, '16294A'), paragraph: { spacing: { before: 0, after: 200 }, keepNext: true } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: H(26, '16294A'), paragraph: { spacing: { before: 280, after: 120 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: H(23, '2F6B3B'), paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: 'bul', levels: [0, 1, 2].map(l => ({ level: l, format: LevelFormat.BULLET, text: ['・', '－', '・'][l], alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 360 + l * 360, hanging: 240 } } } })) },
    { reference: 'num', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 400, hanging: 320 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1300, left: 1134, right: 1134 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '7A8494' })] })] }) },
    children,
  }],
});
Packer.toBuffer(doc).then(b => { fs.writeFileSync(dst, b); console.log('written', dst, b.length, 'bytes / title:', title); });
