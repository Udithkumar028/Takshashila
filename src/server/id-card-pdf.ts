import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";

import { detectDocumentMime } from "@/lib/validators";

export type IdCardPdfInput = {
  fullName: string;
  idNumber: string;
  batchName: string | null;
  emergencyContactName: string;
  emergencyContactPhone: string;
  photo: Uint8Array;
  photoContentType: string;
  signedQrToken: string;
};

function fitFontSize(text: string, font: Awaited<ReturnType<PDFDocument["embedFont"]>>, maxWidth: number, size: number): number {
  let fontSize = size;
  while (fontSize > 8 && font.widthOfTextAtSize(text, fontSize) > maxWidth) fontSize -= 1;
  return fontSize;
}

export async function buildIdCardPdf(input: IdCardPdfInput): Promise<Uint8Array> {
  const detectedPhotoType = detectDocumentMime(input.photo);
  if (detectedPhotoType !== input.photoContentType
    || (detectedPhotoType !== "image/jpeg" && detectedPhotoType !== "image/png")) {
    throw new Error("The member photo is not a valid JPEG or PNG image.");
  }

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 360]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const photo = detectedPhotoType === "image/jpeg"
    ? await pdf.embedJpg(input.photo)
    : await pdf.embedPng(input.photo);
  const qrBytes = await QRCode.toBuffer(input.signedQrToken, {
    type: "png",
    errorCorrectionLevel: "H",
    margin: 1,
    width: 320,
  });
  const qr = await pdf.embedPng(qrBytes);

  page.drawRectangle({ x: 0, y: 0, width: 612, height: 360, color: rgb(0.98, 0.99, 0.98) });
  page.drawRectangle({ x: 0, y: 0, width: 18, height: 360, color: rgb(0.07, 0.37, 0.28) });
  page.drawText("TAKSHASILA", { x: 42, y: 318, size: 18, font: bold, color: rgb(0.07, 0.25, 0.19) });
  page.drawText("MEMBER ID CARD", { x: 42, y: 295, size: 9, font: regular, color: rgb(0.35, 0.39, 0.37) });

  const photoSize = photo.scaleToFit(112, 150);
  page.drawRectangle({ x: 456, y: 164, width: 116, height: 154, color: rgb(0.91, 0.93, 0.91) });
  page.drawImage(photo, {
    x: 458 + (112 - photoSize.width) / 2,
    y: 166 + (150 - photoSize.height) / 2,
    width: photoSize.width,
    height: photoSize.height,
  });

  const name = input.fullName.trim();
  const nameSize = fitFontSize(name, bold, 390, 21);
  page.drawText(name, { x: 42, y: 258, size: nameSize, font: bold, color: rgb(0.09, 0.12, 0.10) });
  page.drawText(input.idNumber, { x: 42, y: 226, size: 15, font: bold, color: rgb(0.07, 0.37, 0.28) });

  page.drawText("BATCH", { x: 42, y: 184, size: 8, font: bold, color: rgb(0.4, 0.43, 0.41) });
  const batchName = input.batchName?.trim() || "Pending assignment";
  page.drawText(batchName, {
    x: 42,
    y: 166,
    size: fitFontSize(batchName, regular, 370, 12),
    font: regular,
    color: rgb(0.12, 0.15, 0.13),
  });

  page.drawLine({ start: { x: 42, y: 144 }, end: { x: 572, y: 144 }, thickness: 1, color: rgb(0.83, 0.86, 0.83) });
  page.drawText("EMERGENCY CONTACT", { x: 42, y: 124, size: 8, font: bold, color: rgb(0.4, 0.43, 0.41) });
  const emergencyContact = `${input.emergencyContactName.trim()} · ${input.emergencyContactPhone.trim()}`;
  page.drawText(emergencyContact, {
    x: 42,
    y: 103,
    size: fitFontSize(emergencyContact, regular, 400, 12),
    font: regular,
    color: rgb(0.12, 0.15, 0.13),
  });

  page.drawImage(qr, { x: 462, y: 28, width: 96, height: 96 });
  page.drawText("Scan to verify", { x: 466, y: 17, size: 8, font: regular, color: rgb(0.4, 0.43, 0.41) });
  return pdf.save();
}
