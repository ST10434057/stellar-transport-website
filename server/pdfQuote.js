const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 46;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const COLOURS = {
  navy: [0.012, 0.106, 0.204],
  blue: [0.024, 0.255, 0.49],
  lightBlue: [0.94, 0.973, 0.996],
  pale: [0.975, 0.984, 0.992],
  ink: [0.07, 0.125, 0.2],
  muted: [0.36, 0.43, 0.52],
  line: [0.82, 0.87, 0.92],
  white: [1, 1, 1],
  orange: [0.95, 0.35, 0.08]
};

function ascii(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\n\r\t]/g, '?')
    .replace(/\r\n?/g, '\n');
}

function pdfEscape(value) {
  return ascii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function colourCommand(colour, stroke = false) {
  const suffix = stroke ? 'RG' : 'rg';
  return `${colour.map(value => Number(value).toFixed(3)).join(' ')} ${suffix}`;
}

function approximateWidth(text, size, bold = false) {
  const factor = bold ? 0.57 : 0.52;
  return ascii(text).length * size * factor;
}

function wrapText(value, size, maxWidth, bold = false) {
  const source = ascii(value || 'Not supplied');
  const paragraphs = source.split('\n');
  const lines = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }

    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && approximateWidth(candidate, size, bold) > maxWidth) {
        lines.push(line);
        line = word;
      } else if (!line && approximateWidth(word, size, bold) > maxWidth) {
        let chunk = '';
        for (const char of word) {
          const next = chunk + char;
          if (chunk && approximateWidth(next, size, bold) > maxWidth) {
            lines.push(chunk);
            chunk = char;
          } else {
            chunk = next;
          }
        }
        line = chunk;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
  }

  return lines.length ? lines : ['Not supplied'];
}

function drawRect(commands, x, yTop, width, height, { fill, stroke, lineWidth = 1 } = {}) {
  const yBottom = PAGE_HEIGHT - yTop - height;
  if (fill) commands.push(colourCommand(fill));
  if (stroke) commands.push(colourCommand(stroke, true));
  commands.push(`${lineWidth} w`);
  commands.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
}

function drawLine(commands, x1, yTop1, x2, yTop2, colour = COLOURS.line, lineWidth = 1) {
  commands.push(colourCommand(colour, true));
  commands.push(`${lineWidth} w`);
  commands.push(`${x1.toFixed(2)} ${(PAGE_HEIGHT - yTop1).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE_HEIGHT - yTop2).toFixed(2)} l S`);
}

function drawText(commands, x, yTop, value, {
  size = 10,
  font = 'F1',
  colour = COLOURS.ink
} = {}) {
  commands.push(colourCommand(colour));
  commands.push(`BT /${font} ${size.toFixed(2)} Tf 1 0 0 1 ${x.toFixed(2)} ${(PAGE_HEIGHT - yTop - size).toFixed(2)} Tm (${pdfEscape(value)}) Tj ET`);
}

function formatDate(value) {
  if (!value) return 'Not supplied';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-ZA', { day: '2-digit', month: 'long', year: 'numeric' }).format(date);
}

function formatSubmitted(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-ZA', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Africa/Johannesburg'
  }).format(date);
}

function buildPdf(objects) {
  let output = '%PDF-1.4\n%STELLAR\n';
  const offsets = [0];

  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(output, 'binary');
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(output, 'binary');
  output += `xref\n0 ${objects.length}\n`;
  output += '0000000000 65535 f \n';
  for (let id = 1; id < objects.length; id += 1) {
    output += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info ${objects.length - 1} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(output, 'binary');
}

export function createQuotePdf(quote) {
  const pages = [];
  let current;
  let y;

  function addHeader(isFirstPage) {
    drawRect(current, 0, 0, PAGE_WIDTH, 102, { fill: COLOURS.navy });
    drawRect(current, 0, 96, PAGE_WIDTH, 6, { fill: COLOURS.blue });
    drawText(current, MARGIN, 27, 'STELLAR TRANSPORT', { size: 23, font: 'F2', colour: COLOURS.white });
    drawText(current, MARGIN, 58, 'TRANSPORT QUOTE REQUEST', { size: 12, font: 'F2', colour: [0.67, 0.86, 1] });
    drawText(current, PAGE_WIDTH - MARGIN - 175, 29, quote.reference, { size: 11, font: 'F2', colour: COLOURS.white });
    drawText(current, PAGE_WIDTH - MARGIN - 175, 51, `Page ${pages.length}`, { size: 8.5, colour: [0.72, 0.82, 0.92] });
    y = 124;

    if (isFirstPage) {
      drawRect(current, MARGIN, y, CONTENT_WIDTH, 48, { fill: COLOURS.lightBlue, stroke: COLOURS.line });
      drawText(current, MARGIN + 14, y + 10, 'REQUEST RECORD - NOT A FINAL PRICE QUOTATION', { size: 10, font: 'F2', colour: COLOURS.blue });
      drawText(current, MARGIN + 14, y + 27, 'This document records the information submitted through the Stellar Transport website for assessment and follow-up.', { size: 8.7, colour: COLOURS.muted });
      y += 66;
    }
  }

  function newPage(isFirstPage = false) {
    current = [];
    pages.push(current);
    addHeader(isFirstPage);
  }

  function ensureSpace(height) {
    if (y + height > PAGE_HEIGHT - 64) newPage(false);
  }

  function addSection(title) {
    ensureSpace(38);
    drawRect(current, MARGIN, y, CONTENT_WIDTH, 28, { fill: COLOURS.blue });
    drawText(current, MARGIN + 12, y + 7, title.toUpperCase(), { size: 10, font: 'F2', colour: COLOURS.white });
    y += 36;
  }

  function addField(label, value) {
    const labelWidth = 142;
    const valueWidth = CONTENT_WIDTH - labelWidth;
    const valueLines = wrapText(value || 'Not supplied', 9.2, valueWidth - 24);
    let cursor = 0;
    let continuation = false;

    while (cursor < valueLines.length) {
      const available = PAGE_HEIGHT - 70 - y;
      const maxLines = Math.max(1, Math.floor((available - 20) / 13));
      if (available < 42) {
        newPage(false);
        continue;
      }

      const lines = valueLines.slice(cursor, cursor + maxLines);
      const height = Math.max(38, 18 + lines.length * 13);
      ensureSpace(height);

      drawRect(current, MARGIN, y, CONTENT_WIDTH, height, { fill: COLOURS.white, stroke: COLOURS.line, lineWidth: 0.7 });
      drawRect(current, MARGIN, y, labelWidth, height, { fill: COLOURS.pale });
      drawLine(current, MARGIN + labelWidth, y, MARGIN + labelWidth, y + height, COLOURS.line, 0.7);
      drawText(current, MARGIN + 11, y + 12, continuation ? `${label} (continued)` : label, { size: 8.5, font: 'F2', colour: COLOURS.blue });

      lines.forEach((line, index) => {
        drawText(current, MARGIN + labelWidth + 12, y + 11 + index * 13, line || ' ', { size: 9.2, colour: COLOURS.ink });
      });

      y += height;
      cursor += lines.length;
      continuation = true;
    }
  }

  newPage(true);

  addSection('Request summary');
  addField('Reference', quote.reference);
  addField('Submitted', formatSubmitted(quote.createdAt));
  addField('Request status', 'New - awaiting assessment by Stellar Transport');

  addSection('Customer details');
  addField('Full name', quote.name);
  addField('Company', quote.company || 'Not supplied');
  addField('Email address', quote.email);
  addField('Phone number', quote.phone);

  addSection('Transport requirement');
  addField('Product / cargo', quote.cargo);
  addField('Approximate quantity', quote.quantity || 'Not supplied');
  addField('Hazardous cargo', quote.hazardous);
  addField('Preferred service', quote.service || 'Not selected');
  addField('Frequency', quote.frequency || 'Not selected');

  addSection('Route and scheduling');
  addField('Collection point', quote.pickup);
  addField('Delivery point', quote.destination);
  addField('Collection date', formatDate(quote.collectionDate));
  addField('Required delivery date', formatDate(quote.deliveryDate));

  addSection('Additional information');
  addField('Additional details', quote.details || 'None supplied');
  addField('Consent recorded', quote.consent ? 'Yes - customer consented to being contacted about this quotation enquiry.' : 'No');

  ensureSpace(70);
  y += 14;
  drawLine(current, MARGIN, y, MARGIN + CONTENT_WIDTH, y, COLOURS.blue, 1.2);
  y += 13;
  drawText(current, MARGIN, y, 'Next step', { size: 10, font: 'F2', colour: COLOURS.blue });
  wrapText('A Stellar Transport representative should review the information, confirm any missing operational details and prepare a formal commercial quotation if the request can be serviced.', 8.8, CONTENT_WIDTH).forEach((line, index) => {
    drawText(current, MARGIN, y + 18 + index * 13, line, { size: 8.8, colour: COLOURS.muted });
  });

  pages.forEach((commands, index) => {
    drawLine(commands, MARGIN, PAGE_HEIGHT - 44, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 44, COLOURS.line, 0.7);
    drawText(commands, MARGIN, PAGE_HEIGHT - 35, 'Generated automatically by the Stellar Transport website prototype.', { size: 7.5, colour: COLOURS.muted });
    drawText(commands, PAGE_WIDTH - MARGIN - 88, PAGE_HEIGHT - 35, `Page ${index + 1} of ${pages.length}`, { size: 7.5, font: 'F2', colour: COLOURS.muted });
  });

  const objects = [null];
  const catalogId = 1;
  const pagesId = 2;
  const pageIds = [];
  const contentIds = [];

  for (let index = 0; index < pages.length; index += 1) {
    pageIds.push(3 + index * 2);
    contentIds.push(4 + index * 2);
  }
  const fontRegularId = 3 + pages.length * 2;
  const fontBoldId = fontRegularId + 1;
  const infoId = fontBoldId + 1;

  objects[catalogId] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;

  pages.forEach((commands, index) => {
    const stream = `${commands.join('\n')}\n`;
    objects[pageIds[index]] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(2)} ${PAGE_HEIGHT.toFixed(2)}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentIds[index]} 0 R >>`;
    objects[contentIds[index]] = `<< /Length ${Buffer.byteLength(stream, 'binary')} >>\nstream\n${stream}endstream`;
  });

  objects[fontRegularId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[fontBoldId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[infoId] = `<< /Title (${pdfEscape(`Stellar Transport quote request ${quote.reference}`)}) /Author (Stellar Transport Website) /Subject (Transport quote request) /Creator (Stellar Transport React and Express Website) >>`;

  return buildPdf(objects);
}

export function pdfFileName(reference) {
  const suffix = String(reference || '').replace(/[^A-Za-z0-9]/g, '').slice(-8) || 'REQUEST';
  return `STQ-${suffix}.pdf`;
}
