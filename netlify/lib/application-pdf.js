// Draws the one-page signed application.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { authorization, config } from '../../authorization.mjs';

const INK = rgb(0.06, 0.09, 0.16);
const GREY = rgb(0.28, 0.33, 0.41);
const LINE = rgb(0.8, 0.84, 0.88);
const GREEN = rgb(0.02, 0.59, 0.41);
const LEFT = 48;
const WIDTH = 612 - LEFT * 2;
const ROW = 29;

// The built-in PDF fonts cover English and Western European letters. Other accents are dropped
// (Nguyễn becomes Nguyen); anything still unprintable is refused rather than printed wrong.
export async function printable(text) {
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  const allowed = new Set(font.getCharacterSet());
  let out = '';
  for (const char of text.normalize('NFC')) {
    const plain = allowed.has(char.codePointAt(0)) ? char : char.normalize('NFD').replace(/\p{M}/gu, '');
    if (![...plain].every((c) => allowed.has(c.codePointAt(0)))) return null;
    out += plain;
  }
  return out;
}

function wrap(text, font, size, width) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  return lines;
}

// `blank` lists fields whose boxes stay empty. Everything else is identical in both copies.
export async function applicationPdf({ fields, signature, audit, blank = [] }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Business Funding Application');
  pdf.setAuthor(config.legalName);
  pdf.setCreationDate(audit.signedAt);
  pdf.setModificationDate(audit.signedAt);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const image = await pdf.embedPng(signature);
  const page = pdf.addPage([612, 792]);
  const value = (name) => (blank.includes(name) ? '' : fields[name]);

  const write = (text, x, y, { size = 10, font = regular, color = INK, max = Infinity } = {}) => {
    const fitted = Math.min(size, size * max / Math.max(font.widthOfTextAtSize(text, size), 1));
    page.drawText(text, { x, y, size: fitted, font, color });
  };

  // Letterhead
  page.drawSvgPath('M16 7 26 25H6Z', { x: LEFT - 6, y: 762, color: INK });
  page.drawSvgPath('M16 16.5 20.7 25h-9.4Z', { x: LEFT - 6, y: 762, color: GREEN });
  write(config.tradeName, LEFT + 28, 741, { size: 17, font: bold });
  write(`${config.legalName}  |  ${config.phone}  |  ${config.email}`, LEFT, 720, { size: 8.5, color: GREY, max: WIDTH });
  page.drawRectangle({ x: LEFT, y: 711, width: WIDTH, height: 1.5, color: GREEN });
  write('Business Funding Application', LEFT, 688, { size: 15, font: bold });

  let y = 680;
  const heading = (text) => { y -= 17; write(text, LEFT, y, { size: 10.5, font: bold }); y -= 6; };
  // Each cell is [label, value, share of the row].
  const row = (...cells) => {
    let x = LEFT;
    y -= ROW;
    for (const [label, text, share] of cells) {
      const width = WIDTH * share;
      page.drawRectangle({ x, y, width, height: ROW, borderColor: LINE, borderWidth: 0.75 });
      write(label, x + 6, y + ROW - 10, { size: 7, color: GREY });
      if (text) write(text, x + 6, y + 7, { size: 10, max: width - 12 });
      x += width;
    }
  };

  heading('Business');
  row(['Legal business name', value('legal_name'), 0.6], ['DBA', value('dba'), 0.4]);
  row(['Entity type', value('entity_type'), 0.3], ['Business start date', value('start_date'), 0.2],
    ['Time in business', value('time_in_business'), 0.2], ['EIN', value('ein'), 0.3]);
  row(['Business address', value('business_address'), 0.7], ['Industry', value('industry'), 0.3]);
  heading('Funding request');
  row(['Amount requested', value('funding_amount'), 0.3], ['Use of funds', value('use_of_funds'), 0.2],
    ['Monthly sales / revenue', value('monthly_revenue'), 0.25], ['Estimated credit score', value('credit_score'), 0.25]);
  heading('Owner');
  row(['Full name', value('owner_name'), 0.7], ['Ownership', value('ownership'), 0.3]);
  row(['Date of birth', value('dob'), 0.5], ['Social Security Number', value('ssn'), 0.5]);
  row(['Phone', value('phone'), 0.4], ['Email', value('email'), 0.6]);
  row(['Home address', value('home_address'), 1]);

  heading('Authorization');
  y -= 5;
  for (const paragraph of authorization) {
    for (const line of wrap(paragraph, regular, 8.5, WIDTH)) { write(line, LEFT, y, { size: 8.5 }); y -= 11; }
    y -= 4;
  }

  // Signature
  y -= 62;
  const size = image.scaleToFit(230, 60);
  page.drawImage(image, { x: LEFT, y: y + 2, width: size.width, height: size.height });
  const under = [['Signature', '', 0, 236], ['Printed name', fields.owner_name, 252, 150], ['Date signed (ET)', audit.dateEt, 418, WIDTH - 418]];
  for (const [label, text, dx, width] of under) {
    page.drawLine({ start: { x: LEFT + dx, y }, end: { x: LEFT + dx + width, y }, thickness: 0.75, color: INK });
    if (text) write(text, LEFT + dx, y + 5, { max: width });
    write(label, LEFT + dx, y - 10, { size: 7, color: GREY });
  }

  // E-SIGN audit footer
  page.drawRectangle({ x: LEFT, y: 30, width: WIDTH, height: 52, color: rgb(0.97, 0.98, 0.99), borderColor: LINE, borderWidth: 0.75 });
  write('E-SIGN audit record', LEFT + 8, 70, { size: 7.5, font: bold });
  write(`Application ID: ${audit.leadId}     IP address: ${audit.ip}     Signature: ${audit.method}`, LEFT + 8, 59, { size: 7.5, color: GREY, max: WIDTH - 16 });
  write(`Signed: ${audit.signedEt}  (${audit.signedUtc})`, LEFT + 8, 48.5, { size: 7.5, color: GREY, max: WIDTH - 16 });
  write(`Device: ${audit.userAgent}`, LEFT + 8, 38, { size: 6.5, color: GREY, max: WIDTH - 16 });

  return pdf.save();
}
