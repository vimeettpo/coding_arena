const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

const NAVY = '#0F172A';
const AMBER = '#F59E0B';
const GRAY = '#64748B';

const ORG_NAME = process.env.CERT_ORG_NAME || 'CodeArena';

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Builds the certificate as an A4 landscape PDF and resolves with a Buffer.
 * cert: { certId, name, contestTitle, rank, totalParticipants, problemsSolved,
 *         totalProblems, score, contestEnd, issuedAt, achievement }
 */
async function generateCertificatePdf(cert, verifyUrl) {
  const qrPng = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 240, color: { dark: NAVY, light: '#FFFFFF' } });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width; // 841.89
    const H = doc.page.height; // 595.28
    const cx = W / 2;

    // --- frame ---
    doc.rect(0, 0, W, H).fill('#FFFFFF');
    doc.lineWidth(6).strokeColor(AMBER).rect(18, 18, W - 36, H - 36).stroke();
    doc.lineWidth(1).strokeColor(NAVY).rect(30, 30, W - 60, H - 60).stroke();

    // --- header ---
    doc.fillColor(AMBER).font('Helvetica-Bold').fontSize(14);
    doc.text(ORG_NAME.toUpperCase().split('').join(' '), 0, 62, { width: W, align: 'center' });

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(34);
    doc.text(cert.achievement ? 'CERTIFICATE OF ACHIEVEMENT' : 'CERTIFICATE OF PARTICIPATION', 0, 92, {
      width: W,
      align: 'center',
    });

    doc.moveTo(cx - 70, 142).lineTo(cx + 70, 142).lineWidth(2).strokeColor(AMBER).stroke();

    doc.fillColor(GRAY).font('Helvetica-Oblique').fontSize(14);
    doc.text('This is to certify that', 0, 160, { width: W, align: 'center' });

    // --- recipient name (shrinks to fit long names) ---
    let nameSize = 44;
    doc.font('Times-BoldItalic');
    while (nameSize > 22 && doc.fontSize(nameSize).widthOfString(cert.name) > W - 200) nameSize -= 2;
    doc.fillColor(NAVY).fontSize(nameSize).text(cert.name, 0, 190, { width: W, align: 'center' });
    const nameBottom = 190 + nameSize * 1.25;
    doc.moveTo(cx - 230, nameBottom).lineTo(cx + 230, nameBottom).lineWidth(0.8).strokeColor(GRAY).stroke();

    // --- body ---
    const bodyTop = nameBottom + 22;
    doc.fillColor(GRAY).font('Helvetica').fontSize(14);
    const lead = cert.achievement
      ? `has secured ${ordinal(cert.rank)} place among ${cert.totalParticipants} participants in the coding contest`
      : 'has successfully participated in the coding contest';
    doc.text(lead, 0, bodyTop, { width: W, align: 'center' });

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(24);
    doc.text(cert.contestTitle, 90, bodyTop + 30, { width: W - 180, align: 'center' });

    const titleBottom = doc.y + 8;
    doc.fillColor(GRAY).font('Helvetica').fontSize(12.5);
    doc.text(
      `held on ${formatDate(cert.contestEnd)}  \u2022  solved ${cert.problemsSolved} of ${cert.totalProblems} problems` +
        `  \u2022  score ${cert.score}  \u2022  rank ${cert.rank} of ${cert.totalParticipants}`,
      60,
      titleBottom,
      { width: W - 120, align: 'center' }
    );

    // --- footer ---
    const footY = H - 135;
    doc.fillColor(GRAY).font('Helvetica').fontSize(10);
    doc.text('Certificate ID', 70, footY + 18, { width: 220, align: 'left' });
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(13).text(cert.certId, 70, footY + 32, { width: 240, align: 'left' });
    doc.fillColor(GRAY).font('Helvetica').fontSize(10).text(`Issued on ${formatDate(cert.issuedAt)}`, 70, footY + 52, {
      width: 240,
      align: 'left',
    });

    // signature
    doc.moveTo(cx - 90, footY + 38).lineTo(cx + 90, footY + 38).lineWidth(0.8).strokeColor(NAVY).stroke();
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11).text(`${ORG_NAME} Contest Committee`, cx - 120, footY + 44, {
      width: 240,
      align: 'center',
    });

    // QR code
    const qrSize = 84;
    const qrX = W - 70 - qrSize;
    doc.image(qrPng, qrX, footY - 6, { width: qrSize, height: qrSize });
    doc.fillColor(GRAY).font('Helvetica').fontSize(8.5).text('Scan to verify', qrX - 8, footY + qrSize - 2, {
      width: qrSize + 16,
      align: 'center',
    });

    doc.end();
  });
}

module.exports = { generateCertificatePdf };
