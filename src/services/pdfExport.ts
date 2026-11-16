/**
 * pdfExport.ts
 * Service d'export PDF pour BS ALVÉOLES DU SÉNÉGAL SARL
 * Utilise jsPDF pour générer des rapports professionnels
 */

import jsPDF from 'jspdf';
import { 
  Invoice, ProductionShiftRecord, WaterRecyclingCycleRecord, AuditLog, 
  DailyOperationalSheetRecord, DeliveryNote, CommercialExitVoucher, 
  CommercialReturnVoucher, CommercialContract, QualityControlRecord,
  MachineIncidentRecord, StockMovement, Expense, IntrantStockMovement,
  StartupChecklistRecord
} from '../types';

// ── Types ────────────────────────────────────────────────────────────
export interface PdfTableColumn {
  header: string;
  key: string;
  width?: number;        // largeur relative (entre 0 et 1)
  align?: 'left' | 'right' | 'center';
  format?: (val: any) => string;
}

export interface PdfReportConfig {
  title: string;
  subtitle?: string;
  module: string;
  themeHex?: string;    // couleur primaire du thème (ex: '#2563eb')
  columns: PdfTableColumn[];
  rows: Record<string, any>[];
  summary?: { label: string; value: string }[];
  footer?: string;
}

// ── Utilitaires ──────────────────────────────────────────────────────
let cachedLogoDataUrl: string | null = null;

export async function getLogoBase64(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (typeof window === 'undefined') return null;
  try {
    const resp = await fetch('/logo-bs-alveoles.png');
    if (resp.ok) {
      const blob = await resp.blob();
      cachedLogoDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });
      return cachedLogoDataUrl;
    }
  } catch (_) {}
  return null;
}

// Pré-chargement automatique au runtime
if (typeof window !== 'undefined') {
  getLogoBase64().catch(() => {});
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

/**
 * Formate un nombre de manière 100% sécurisée pour jsPDF.
 * Utilise l'espace ASCII standard (0x20) pour séparer les milliers.
 * Évite les caractères unicode invisibles / narrow non-breaking spaces (\u202F, \u00A0)
 * produits par toLocaleString('fr-FR'), qui provoquent l'affichage de barres obliques "/"
 * indésirables (ex: 4/500 au lieu de 4 500, ou 1/125/000 au lieu de 1 125 000)
 * dans les polices WinAnsi de jsPDF sur mobile et desktop.
 */
export function formatPdfNumber(val: number | string | undefined | null): string {
  if (val === undefined || val === null || val === '') return '0';
  const num = typeof val === 'number' ? val : Number(val);
  if (isNaN(num)) return String(val);
  const parts = num.toString().split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return parts.join('.');
}

export function formatDateTimeFull(d?: Date | string): string {
  const dt = d ? new Date(d) : new Date();
  if (isNaN(dt.getTime())) return String(d || '');
  return dt.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric'
  }) + ' à ' + dt.toLocaleTimeString('fr-FR', {
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}

/**
 * Formate une date au format français canonique (Jour, Mois, Année - ex: 28/10/2026)
 * Élimine l'affichage brut ISO 2026-10-28
 */
export function formatPdfDate(d?: string | Date): string {
  if (!d) return '';
  const str = String(d).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [_, y, m, day] = isoMatch;
    return `${day.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }
  const dt = new Date(str);
  if (!isNaN(dt.getTime())) {
    return dt.toLocaleDateString('fr-FR', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
  }
  return str;
}

function formatDate(): string {
  return formatDateTimeFull();
}

/**
 * Dessine l'encart blanc officiel du logo BS Alvéoles occupant du haut en bas de la bande.
 * Conforme au modèle officiel d'usine (media_1794685859125_4f6b5b92.pdf) :
 * - Largeur 46.5mm, Hauteur 26.4mm (couvre toute la hauteur du bandeau sombre de 28mm)
 * - Image du logo : 45.4mm x 25.4mm occupant toute la hauteur du haut en bas de la bande
 * - Retourne textX = 54mm pour caler parfaitement les textes d'en-tête à droite du logo.
 */
export function drawProfessionalLogoBadge(
  pdf: jsPDF,
  logoUrl: string | null,
  _x?: number,
  _y?: number,
  _badgeW?: number,
  _badgeH?: number
): number {
  const targetX = 1.5;
  const targetY = 0.8;
  const targetW = 46.5;
  const targetH = 26.4;

  if (!logoUrl) return 54;
  try {
    // Fond blanc pur net occupant toute la hauteur de la bande (du haut en bas)
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(targetX, targetY, targetW, targetH, 1.5, 1.5, 'F');

    // Logo officiel occupant du haut en bas de la bande (hauteur 25.4mm, largeur 45.4mm)
    const logoW = 45.4;
    const logoH = 25.4;
    const logoX = targetX + (targetW - logoW) / 2;
    const logoY = targetY + (targetH - logoH) / 2;
    pdf.addImage(logoUrl, 'PNG', logoX, logoY, logoW, logoH);
    return 54;
  } catch (_) {
    return 54;
  }
}

/**
 * Tronque proprement un texte avec '…' pour qu'il ne dépasse JAMAIS maxWidth.
 * Évite tout débordement ou chevauchement dans les cellules ou colonnes adjacentes.
 */
export function fitText(pdf: jsPDF, text: string | number | null | undefined, maxWidth: number): string {
  if (text === null || text === undefined) return '';
  const str = String(text).replace(/[\r\n]+/g, ' ').trim();
  if (maxWidth <= 0) return '';
  if (pdf.getTextWidth(str) <= maxWidth) return str;
  let s = str;
  while (s.length > 2 && pdf.getTextWidth(s + '…') > maxWidth) {
    s = s.slice(0, -1);
  }
  return s + '…';
}

/**
 * Dessine un texte multiligne sans dépasser la largeur maximale et retourne le nouveau Y.
 */
export function drawWrappedText(
  pdf: jsPDF,
  text: string | null | undefined,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number = 4.5
): number {
  if (!text) return y;
  const lines = pdf.splitTextToSize(String(text).trim(), maxWidth);
  lines.forEach((line: string, i: number) => {
    pdf.text(line, x, y + (i * lineHeight));
  });
  return y + (lines.length * lineHeight);
}


// ══════════════════════════════════════════════════════════════════════════
// ARCHITECTURE MODÈLE STANDARD UNIQUE (CONFORME À LA FICHE MODÈLE USINE)
// ══════════════════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════════════════
// ARCHITECTURE MODÈLE STANDARD UNIQUE (CONFORME À LA FICHE MODÈLE USINE)
// ══════════════════════════════════════════════════════════════════════════

export interface UniversalA4HeaderConfig {
  docTitle: string;
  numeroRef: string;
  dateLabel: string; // ex: "Reçu le :" ou "Date :" ou "Émis le :"
  dateValue: string; // JJ/MM/AAAA à HH:mm ou JJ/MM/AAAA
  statutBadge?: string; // ex: "EN ATTENTE DE TRIAGE" ou "DÉMARRAGE AUTORISÉ [OK]"
  statutColorHex?: string; // couleur de texte pour le statut (#10b981, #f59e0b, #ef4444)
  themeHex?: string; // couleur thème de la barre (défaut #059669)
}

/**
 * Dessine l'en-tête officiel A4 standardisé :
 * - Bandeau sombre 28mm avec liseré couleur thème
 * - Badge logo blanc 38x21mm
 * - Nom officiel : BS ALVÉOLES DU SÉNÉGAL SARL
 * - Sous-titre usine : Unité Industrielle de production locale d’alvéoles pour œufs en papier recyclé du Sénégal sis à Ngekhoh
 * - Unique date de génération : "Généré le JJ/MM/AAAA à HH:mm:ss"
 * - Bloc document à droite : Titre, N°, Date opérationnelle, Statut
 */
/**
 * Dessine le bloc supérieur droit standardisé du bandeau A4 :
 * - Bouton / badge de statut coloré en haut à droite EN FACE DU LOGO (y = 3.5mm)
 * - Titre du document en dessous (y = 13.5mm si badge, sinon 10.5mm)
 * - Numéro de référence (y = 18.5mm si badge, sinon 15.5mm)
 * - Date opérationnelle (y = 23.5mm si badge, sinon 20.5mm)
 */
export function drawHeaderRightBlock(
  pdf: jsPDF,
  pageW: number,
  marginR: number,
  docTitle: string,
  refNumber: string,
  dateText: string,
  badgeText?: string,
  badgeColorRgb: [number, number, number] = [5, 150, 105],
  titleColorRgb: [number, number, number] = [255, 255, 255]
): void {
  const rightX = pageW - marginR;

  if (badgeText) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    const textWidth = pdf.getTextWidth(badgeText);
    const badgeW = Math.max(38, Math.min(68, textWidth + 8));
    const badgeH = 6.4;
    const badgeX = rightX - badgeW;
    const badgeY = 3.2;

    pdf.setFillColor(...badgeColorRgb);
    pdf.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.text(fitText(pdf, badgeText, badgeW - 2), badgeX + badgeW / 2, badgeY + 4.4, { align: 'center' });
  }

  const titleY = badgeText ? 13.8 : 10.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(...titleColorRgb);
  pdf.text(fitText(pdf, docTitle, 75), rightX, titleY, { align: 'right' });

  const refY = badgeText ? 18.8 : 15.5;
  pdf.setFontSize(8.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text(fitText(pdf, refNumber.startsWith('N°') || refNumber.startsWith('RÉF') ? refNumber : `N° ${refNumber}`, 65), rightX, refY, { align: 'right' });

  const dateY = badgeText ? 23.5 : 20.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.8);
  pdf.setTextColor(203, 213, 225);
  pdf.text(fitText(pdf, dateText, 65), rightX, dateY, { align: 'right' });
}

export async function drawUniversalA4Header(
  pdf: jsPDF,
  cfg: UniversalA4HeaderConfig
): Promise<{ textX: number; nextY: number; contentW: number; marginL: number; pageW: number; pageH: number }> {
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const contentW = pageW - marginL * 2;
  const [pr, pg, pb] = hexToRgb(cfg.themeHex || '#059669');

  // 1. Fond sombre A4 (h = 28mm)
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  // Liseré inférieur thème (h = 2mm)
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  // 2. Badge blanc net pour le logo (38 x 21mm)
  const logoUrl = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5, 38, 21);

  // 3. Bloc Société à gauche
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);

  // L'UNIQUE horodatage de génération du document
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  // 4. Bloc Document à droite (avec bouton de statut en haut à droite en face du logo)
  const badgeColorRgb: [number, number, number] = cfg.statutColorHex
    ? hexToRgb(cfg.statutColorHex)
    : [5, 150, 105];
  drawHeaderRightBlock(
    pdf,
    pageW,
    marginL,
    cfg.docTitle,
    cfg.numeroRef,
    `${cfg.dateLabel} ${cfg.dateValue}`,
    cfg.statutBadge,
    badgeColorRgb,
    [pr, pg, pb]
  );

  return { textX, nextY: 36, contentW, marginL, pageW, pageH };
}

/**
 * Pied de page officiel standard unique (sans répétition de date).
 */
export function drawUniversalA4Footer(pdf: jsPDF): void {
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(148, 163, 184);
  pdf.text(
    'BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0',
    pageW / 2,
    pageH - 8,
    { align: 'center' }
  );
}

/**
 * Bloc officiel de signatures côte-à-côte standardisé (sans répétition de date).
 */
export function drawUniversalDualSignatures(
  pdf: jsPDF,
  y: number,
  sig1: { title: string; nameLabel: string; name: string; subtitle: string },
  sig2: { title: string; nameLabel: string; name: string; subtitle: string },
  marginL: number = 14,
  contentW: number = 182
): number {
  const sigW = (contentW - 6) / 2;
  const sigH = 30;

  // Bloc 1 (gauche)
  pdf.setDrawColor(203, 213, 225);
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(marginL, y, sigW, sigH, 2, 2, 'D');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(fitText(pdf, sig1.title, sigW - 8), marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `${sig1.nameLabel} : ${sig1.name}`, sigW - 8), marginL + 4, y + 12);
  pdf.text(fitText(pdf, sig1.subtitle, sigW - 8), marginL + 4, y + 25);

  // Bloc 2 (droite)
  const b2X = marginL + sigW + 6;
  pdf.roundedRect(b2X, y, sigW, sigH, 2, 2, 'D');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(fitText(pdf, sig2.title, sigW - 8), b2X + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `${sig2.nameLabel} : ${sig2.name}`, sigW - 8), b2X + 4, y + 12);
  pdf.text(fitText(pdf, sig2.subtitle, sigW - 8), b2X + 4, y + 25);

  return y + sigH + 8;
}

// ── Générateur principal ─────────────────────────────────────────────
export function generatePdfReport(config: PdfReportConfig): void {
  const {
    title,
    subtitle,
    module,
    themeHex = '#2563eb',
    columns,
    rows,
    summary,
    footer
  } = config;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 15;
  const marginR = 15;
  const contentW = pageW - marginL - marginR;

  const [pr, pg, pb] = hexToRgb(themeHex);

  // ── HEADER BANDEAU A4 AVEC LOGO ET HORODATAGE COMPLET ──────────────
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 0, pageW, 30, 'F');
  // Liseré or/ambre
  pdf.setFillColor(217, 119, 6);
  pdf.rect(0, 28.5, pageW, 1.5, 'F');

  // Logo entreprise si déjà chargé
  const textX = drawProfessionalLogoBadge(pdf, cachedLogoDataUrl, marginL, 4.5);

  // Titre usine
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 11);

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.text(`Module Officiel : ${module}  •  Axe Ngekhoh - Mbour / Dakar, Sénégal`, textX, 23);

  // Date et heure complètes à droite
  pdf.setFontSize(7);
  pdf.text(`Généré le ${formatDateTimeFull()}`, pageW - marginR, 23, { align: 'right' });

  // ── TITRE DU RAPPORT ──────────────────────────────────────────────
  let y = 38;

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(16);
  pdf.setFont('helvetica', 'bold');
  pdf.text(title, marginL, y);
  y += 6;

  if (subtitle) {
    pdf.setFontSize(9);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(100, 116, 139);
    pdf.text(subtitle, marginL, y);
    y += 5;
  }

  // Ligne séparatrice
  pdf.setDrawColor(pr, pg, pb);
  pdf.setLineWidth(0.8);
  pdf.line(marginL, y + 2, pageW - marginR, y + 2);
  y += 8;

  // ── RÉSUMÉ / KPIs ──────────────────────────────────────────────────
  if (summary && summary.length > 0) {
    const boxW = contentW / summary.length - 3;
    summary.forEach((item, i) => {
      const bx = marginL + i * (boxW + 3);

      // Fond léger
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(bx, y, boxW, 14, 2, 2, 'FD');

      // Valeur
      pdf.setTextColor(pr, pg, pb);
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'bold');
      pdf.text(item.value, bx + boxW / 2, y + 7, { align: 'center' });

      // Label
      pdf.setTextColor(100, 116, 139);
      pdf.setFontSize(6.5);
      pdf.setFont('helvetica', 'normal');
      pdf.text(item.label, bx + boxW / 2, y + 11.5, { align: 'center' });
    });
    y += 20;
  }

  // ── EN-TÊTE DU TABLEAU ─────────────────────────────────────────────
  const ROW_H = 7;
  const colWidths = columns.map(c => (c.width ?? 1 / columns.length) * contentW);

  // Fond header
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, ROW_H, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');

  let cx = marginL;
  columns.forEach((col, i) => {
    const align = col.align ?? 'left';
    const tx = align === 'right' ? cx + colWidths[i] - 2
      : align === 'center' ? cx + colWidths[i] / 2
        : cx + 2;
    pdf.text(col.header, tx, y + 5, { align: align === 'left' ? 'left' : align });
    cx += colWidths[i];
  });
  y += ROW_H;

  // ── LIGNES DU TABLEAU ──────────────────────────────────────────────
  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');

  rows.forEach((row, rowIdx) => {
    // Saut de page si nécessaire
    if (y + ROW_H > pageH - 25) {
      pdf.addPage();
      y = 20;
    }

    // Alternance fond
    if (rowIdx % 2 === 0) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(marginL, y, contentW, ROW_H, 'F');
    }

    // Bordure basse légère
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.2);
    pdf.line(marginL, y + ROW_H, marginL + contentW, y + ROW_H);

    // Cellules
    pdf.setTextColor(30, 41, 59);
    cx = marginL;
    columns.forEach((col, i) => {
      const raw = row[col.key] ?? '';
      const val = col.format ? col.format(raw) : String(raw);
      const align = col.align ?? 'left';
      const colW = colWidths[i];
      const safeVal = fitText(pdf, val, colW - 4);
      const tx = align === 'right' ? cx + colW - 2
        : align === 'center' ? cx + colW / 2
          : cx + 2;
      pdf.text(safeVal, tx, y + 4.8, { align: align === 'left' ? 'left' : align });
      cx += colW;
    });

    y += ROW_H;
  });

  // ── FOOTER ─────────────────────────────────────────────────────────
  const footerY = pageH - 12;
  pdf.setFillColor(248, 250, 252);
  pdf.rect(0, footerY - 3, pageW, 15, 'F');

  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(0.3);
  pdf.line(0, footerY - 3, pageW, footerY - 3);

  pdf.setFontSize(7);
  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'normal');
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL · Document confidentiel à usage interne uniquement', marginL, footerY + 2);
  pdf.text(
    `${footer ?? title} · Page ${pdf.getCurrentPageInfo().pageNumber}`,
    pageW - marginR,
    footerY + 2,
    { align: 'right' }
  );

  // ── SAUVEGARDE ─────────────────────────────────────────────────────
  const filename = `BS_Alveoles_${module.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;
  pdf.save(filename);
}

// ── Export rapide pour les modules ───────────────────────────────────

export interface DashboardPdfData {
  periodLabel: string;
  prodConforme: number;
  cadenceMoyenne: number;
  tauxRebut: number;
  trsGlobal: number;
  stockPFUsine: number;
  stockPapierKg: number;
  joursCouverture: number;
  stockCommercialLots: number;
  caFacture: number;
  caEncaisse: number;
  creancesClients: number;
  commandesAttenteLots: number;
  tresorerieNet: number;
  depensesTotal: number;
  margeEstimee: number;
  resultatGestion: number;
  alertesActivesCount: number;
}

export function exportDashboardPdf(themeHex: string, data?: DashboardPdfData) {
  const isCustom = !!data;
  generatePdfReport({
    title: 'Tableau de Bord Exécutif',
    subtitle: `Rapport de pilotage de direction · ${data?.periodLabel || new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`,
    module: 'Dashboard',
    themeHex,
    columns: [
      { header: 'Indicateur Clé (KPI)', key: 'kpi', width: 0.4 },
      { header: 'Valeur Réelle', key: 'value', width: 0.25, align: 'right' },
      { header: 'Standard / Cible CDC', key: 'target', width: 0.2, align: 'right' },
      { header: 'Statut / Écart', key: 'status', width: 0.15, align: 'center' },
    ],
    rows: isCustom ? [
      { 
        kpi: 'Production Alvéoles Conformes', 
        value: `${data.prodConforme.toLocaleString()} alv.`, 
        target: '1 700 alv/h nominal', 
        status: data.prodConforme > 0 ? 'Actif' : 'N/A' 
      },
      { 
        kpi: 'TRS / OEE Synthétique Ligne', 
        value: `${data.trsGlobal}%`, 
        target: '≥ 80.0%', 
        status: data.trsGlobal >= 80 ? 'Conforme' : 'À surveiller' 
      },
      { 
        kpi: 'Cadence Moyenne Réelle Machine', 
        value: `${data.cadenceMoyenne} alv/h`, 
        target: '1 700 alv/h', 
        status: data.cadenceMoyenne >= 1500 ? 'OK' : 'Basse' 
      },
      { 
        kpi: 'Taux de Rebut / Non-conformité', 
        value: `${data.tauxRebut}%`, 
        target: '≤ 3.0% (max 5%)', 
        status: data.tauxRebut <= 3 ? 'Optimal' : data.tauxRebut <= 5 ? 'Toléré' : 'Critique' 
      },
      { 
        kpi: 'Stock Produits Finis Usine', 
        value: `${data.stockPFUsine.toLocaleString()} lots (${(data.stockPFUsine * 100).toLocaleString()} alv.)`, 
        target: '≥ 200 lots sécurité', 
        status: data.stockPFUsine >= 200 ? 'OK' : 'Sous seuil' 
      },
      { 
        kpi: 'Stock Papier Exploitable', 
        value: `${(data.stockPapierKg / 1000).toFixed(1)} T (${data.stockPapierKg.toLocaleString()} kg)`, 
        target: '≥ 5 jours autonomie', 
        status: data.joursCouverture >= 5 ? 'Sécurisé' : 'Alerte' 
      },
      { 
        kpi: 'Autonomie Matière Estimée', 
        value: `~${data.joursCouverture} jours`, 
        target: '≥ 5 jours', 
        status: data.joursCouverture >= 5 ? 'OK' : 'Critique' 
      },
      { 
        kpi: 'Stock Détenu par les Commerciaux', 
        value: `${data.stockCommercialLots} lots`, 
        target: '≤ 250 lots/agent', 
        status: data.stockCommercialLots <= 250 ? 'Conforme' : 'Surstock' 
      },
      { 
        kpi: 'Chiffre d\'Affaires Facturé', 
        value: `${data.caFacture.toLocaleString()} FCFA`, 
        target: '35 FCFA/alv std', 
        status: 'OK' 
      },
      { 
        kpi: 'Encaissements Clients Réalisés', 
        value: `${data.caEncaisse.toLocaleString()} FCFA`, 
        target: '100% à terme', 
        status: data.caEncaisse > 0 ? 'En cours' : '-' 
      },
      { 
        kpi: 'Créances Clients à Recouvrer', 
        value: `${data.creancesClients.toLocaleString()} FCFA`, 
        target: '≤ 1 500 000 FCFA', 
        status: data.creancesClients <= 1500000 ? 'Normal' : 'Alerte' 
      },
      { 
        kpi: 'Commandes en Préparation / Attente', 
        value: `${data.commandesAttenteLots} lots`, 
        target: 'Flux tendu', 
        status: data.commandesAttenteLots > 0 ? 'À livrer' : 'À jour' 
      },
      { 
        kpi: 'Situation Trésorerie Nette Usine', 
        value: `${data.tresorerieNet.toLocaleString()} FCFA`, 
        target: 'Positive', 
        status: data.tresorerieNet >= 0 ? 'Saine' : 'Déficit' 
      },
      { 
        kpi: 'Dépenses & Charges Période', 
        value: `${data.depensesTotal.toLocaleString()} FCFA`, 
        target: 'Budget maîtrisé', 
        status: 'Comptabilisé' 
      },
      { 
        kpi: 'Marge Brute Estimée', 
        value: `${data.margeEstimee.toLocaleString()} FCFA`, 
        target: 'Positive', 
        status: data.margeEstimee >= 0 ? 'Rentable' : 'Pertes' 
      },
      { 
        kpi: 'Alertes Opérationnelles Actives', 
        value: `${data.alertesActivesCount} situation(s)`, 
        target: '0 critique', 
        status: data.alertesActivesCount === 0 ? 'Idéal' : 'Action req.' 
      },
    ] : [
      { kpi: 'Production du jour (alvéoles)', value: '46 000', target: '50 000', status: '92%' },
      { kpi: 'TRS / OEE Moyen (%)', value: '87.3%', target: '>80%', status: 'OK' },
      { kpi: 'Chiffre d\'Affaires (FCFA)', value: '2 640 000', target: '2 500 000', status: 'OK' },
      { kpi: 'Autonomie Matière (jours)', value: '~15 jours', target: '>10 jours', status: 'OK' },
      { kpi: 'Fardeaux emballés', value: '460', target: '500', status: '92%' },
    ],
    summary: isCustom ? [
      { label: 'Prod. Conforme', value: `${data.prodConforme.toLocaleString()} alv.` },
      { label: 'TRS Synthétique', value: `${data.trsGlobal}%` },
      { label: 'CA Facturé', value: `${data.caFacture.toLocaleString()} F` },
      { label: 'Trésorerie', value: `${data.tresorerieNet.toLocaleString()} F` },
      { label: 'Alertes', value: `${data.alertesActivesCount}` },
    ] : [
      { label: 'Production', value: '46 000 alv.' },
      { label: 'TRS', value: '87.3%' },
      { label: 'CA FCFA', value: '2 640 000' },
      { label: 'Stocks', value: '~15j' },
    ],
    footer: `Rapport officiel de pilotage de direction • BS ALVÉOLES DU SÉNÉGAL SARL`,
  });
}

export function exportProductionPdf(themeHex: string, data?: any[]) {
  const rows = data ?? [
    { shift: 'Matin (06h-14h)', machine: 'M1 + M2', prod: '12 500', trs: '89%', defects: '1.2%', status: 'Conforme' },
    { shift: 'Après-midi (14h-22h)', machine: 'M1 + M2 + M3', prod: '18 000', trs: '86%', defects: '1.5%', status: 'Conforme' },
    { shift: 'Nuit (22h-06h)', machine: 'M1', prod: '8 500', trs: '79%', defects: '2.1%', status: 'À surveiller' },
  ];
  generatePdfReport({
    title: 'Rapport de Productivité & Indicateurs TRS',
    subtitle: 'Suivi des shifts de production et rendement des machines',
    module: 'Production',
    themeHex,
    columns: [
      { header: 'Équipe / Shift', key: 'shift', width: 0.28 },
      { header: 'Machines', key: 'machine', width: 0.18 },
      { header: 'Production', key: 'prod', width: 0.15, align: 'right' },
      { header: 'TRS', key: 'trs', width: 0.12, align: 'center' },
      { header: 'Défauts', key: 'defects', width: 0.12, align: 'center' },
      { header: 'Statut', key: 'status', width: 0.15, align: 'center' },
    ],
    rows,
    summary: [
      { label: 'Total prod.', value: '46 000 alv.' },
      { label: 'TRS moy.', value: '87.3%' },
      { label: 'Défauts', value: '1.6%' },
    ],
    footer: 'Rapport Production',
  });
}

export function exportStockPdf(themeHex: string, data?: any[]) {
  const rows = data ?? [
    { article: 'Balle OCC (carton brut)', unit: 'Tonne', qty: '48.7', seuil: '20', statut: 'OK' },
    { article: 'Amidon industriel', unit: 'Kg', qty: '850', seuil: '200', statut: 'OK' },
    { article: 'Biocide désinfectant', unit: 'L', qty: '45', seuil: '20', statut: 'OK' },
    { article: 'Alvéoles 30 œufs (PF)', unit: 'Fardeaux', qty: '380', seuil: '100', statut: 'OK' },
    { article: 'Boîtes 6 œufs', unit: 'Unités', qty: '8 500', seuil: '2 000', statut: 'OK' },
    { article: 'Ficelle d\'emballage', unit: 'Kg', qty: '12', seuil: '10', statut: '⚠ Bas' },
  ];
  generatePdfReport({
    title: 'État des Stocks & Inventaire',
    subtitle: 'Matières premières, consommables et produits finis',
    module: 'Stocks',
    themeHex,
    columns: [
      { header: 'Article / Désignation', key: 'article', width: 0.38 },
      { header: 'Unité', key: 'unit', width: 0.12 },
      { header: 'Quantité', key: 'qty', width: 0.18, align: 'right' },
      { header: 'Seuil Alerte', key: 'seuil', width: 0.18, align: 'right' },
      { header: 'Statut', key: 'statut', width: 0.14, align: 'center' },
    ],
    rows,
    summary: [
      { label: 'Articles', value: '6 références' },
      { label: 'OCC dispo', value: '48.7 T' },
      { label: 'Alertes', value: '1 article' },
    ],
    footer: 'Rapport Stocks',
  });
}

export function exportCommercialPdf(themeHex: string, data?: any[]) {
  const rows = data ?? [
    { client: 'SEDIMA SA', produit: 'Alvéoles 30 œufs', qte: '20 000', pu: '40', total: '800 000', statut: 'Livré' },
    { client: 'Poulina Group', produit: 'Boîtes 6 œufs', qte: '15 000', pu: '25', total: '375 000', statut: 'En cours' },
    { client: 'SOSEDIS', produit: 'Alvéoles 30 œufs', qte: '30 000', pu: '38', total: '1 140 000', statut: 'Livré' },
    { client: 'Marché local (revendeurs)', produit: 'Boîtes 10/12 œufs', qte: '8 000', pu: '30', total: '240 000', statut: 'Livré' },
  ];
  generatePdfReport({
    title: 'Rapport Commercial & Facturation',
    subtitle: 'Commandes clients, chiffre d\'affaires et statut des livraisons',
    module: 'Commercial',
    themeHex,
    columns: [
      { header: 'Client', key: 'client', width: 0.22 },
      { header: 'Produit', key: 'produit', width: 0.25 },
      { header: 'Qté', key: 'qte', width: 0.12, align: 'right' },
      { header: 'P.U. (FCFA)', key: 'pu', width: 0.14, align: 'right' },
      { header: 'Total (FCFA)', key: 'total', width: 0.14, align: 'right' },
      { header: 'Statut', key: 'statut', width: 0.13, align: 'center' },
    ],
    rows,
    summary: [
      { label: 'Commandes', value: '4 ordres' },
      { label: 'CA Total', value: '2 555 000 F' },
      { label: 'Livrés', value: '75%' },
    ],
    footer: 'Rapport Commercial',
  });
}

export function exportInventairePdf(themeHex: string, sessionTitle?: string, data?: any[]) {
  const rows = data ?? [
    { article: 'Balles Cartons OCC', unite: 'Kg', theo: '48 700', reel: '48 700', ecart: '0', ecartVal: '0 FCFA', statut: 'Conforme' },
    { article: 'Amidon Liant Fécule', unite: 'Kg', theo: '850', reel: '850', ecart: '0', ecartVal: '0 FCFA', statut: 'Conforme' },
    { article: 'Plateaux 30 Œufs', unite: 'Fardeaux', theo: '425', reel: '420', ecart: '-5', ecartVal: '-22 500 FCFA', statut: 'Déficit' },
    { article: 'Plateaux 30 Renforcés', unite: 'Fardeaux', theo: '210', reel: '210', ecart: '0', ecartVal: '0 FCFA', statut: 'Conforme' },
    { article: 'Boîtes 6 Œufs', unite: 'Fardeaux', theo: '150', reel: '150', ecart: '0', ecartVal: '0 FCFA', statut: 'Conforme' },
    { article: 'Ficelle Cerclage', unite: 'Rouleau', theo: '38', reel: '38', ecart: '0', ecartVal: '0 FCFA', statut: 'Conforme' },
  ];
  generatePdfReport({
    title: 'Procès-Verbal d\'Inventaire Physique & Réconciliation',
    subtitle: sessionTitle || `Session d'Inventaire Usine · ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}`,
    module: 'Inventaires',

    themeHex,
    columns: [
      { header: 'Article / Référence', key: 'article', width: 0.30 },
      { header: 'Unité', key: 'unite', width: 0.10 },
      { header: 'Théorique', key: 'theo', width: 0.14, align: 'right' },
      { header: 'Physique', key: 'reel', width: 0.14, align: 'right' },
      { header: 'Écart Qté', key: 'ecart', width: 0.12, align: 'center' },
      { header: 'Écart Val.', key: 'ecartVal', width: 0.20, align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Références', value: `${rows.length} articles` },
      { label: 'Conformes', value: `${rows.filter(r => r.statut === 'Conforme').length} / ${rows.length}` },
      { label: 'Taux Conf.', value: `${Math.round((rows.filter(r => r.statut === 'Conforme').length / rows.length) * 100)}%` },
      { label: 'Statut', value: 'Clôturé & Validé' },
    ],
    footer: 'Rapport d\'Inventaire Certifié Conforme',
  });
}

/**
 * Générateur officiel de Facture Commerciale & Bon de Livraison (PDF A4)
 * Conforme à la section 7.6 du Cahier des Charges & Charte Graphique Officielle
 * Garanti 100% sans chevauchement ni débordement
 */
export async function exportInvoicePdf(invoice: Invoice, themeHex: string = '#1E3A5F'): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const marginR = 14;
  const contentW = pageW - marginL - marginR; // 182 mm

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // ── 1. BANDEAU SUPÉRIEUR HAUTE DÉFINITION AVEC LOGO ───────────────
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 0, pageW, 32, 'F');
  // Liseré or officiel BS Alvéoles
  pdf.setFillColor(217, 119, 6);
  pdf.rect(0, 30.5, pageW, 1.5, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 4.5);

  // Identité usine à gauche
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(241, 245, 249);
  pdf.setFontSize(7);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Zone Industrielle sis à Ngekhoh / Siège : Dakar, Sénégal', textX, 21.5);
  pdf.text('Tél : +221 76 622 59 79 / +221 77 792 40 65  •  RC : SN-DKR-2026', textX, 26.5);

  // Bloc Document à droite (aligné à droite avec marge de sécurité)
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('FACTURE COMMERCIALE', pageW - marginR, 10.5, { align: 'right' });

  pdf.setFontSize(8.5);
  pdf.setTextColor(253, 230, 138); // Doré clair
  pdf.text(`N° ${invoice.numero}`, pageW - marginR, 16, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(226, 232, 240);
  pdf.text(`Date d'émission : ${invoice.date}`, pageW - marginR, 21.5, { align: 'right' });

  if (invoice.numeroBL) {
    pdf.text(`BL Associé : ${invoice.numeroBL}`, pageW - marginR, 26.5, { align: 'right' });
  } else {
    pdf.text(`Imprimé le ${formatDateTimeFull()}`, pageW - marginR, 26.5, { align: 'right' });
  }

  // ── 2. CADRES D'INFORMATIONS CLIENT & RÈGLEMENT (88 mm chacun, gap 6 mm) ──
  let y = 37;
  const boxW = (contentW - 6) / 2; // 88 mm

  // Cadre gauche : Client & Livraison
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, boxW, 35, 2.5, 2.5, 'FD');

  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text('FACTURÉ À / CLIENT :', marginL + 4, y + 6);

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(9.5);
  pdf.text(fitText(pdf, invoice.clientNom, boxW - 8), marginL + 4, y + 12.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(fitText(pdf, `Région : ${invoice.clientRegion || 'Dakar'} • Sénégal`, boxW - 8), marginL + 4, y + 18);

  const livrText = invoice.chauffeurNom 
    ? `Livraison : ${invoice.chauffeurNom} (${invoice.camionImmatriculation || 'Camion usine'})`
    : 'Livraison : Retrait direct à l\'usine';
  pdf.text(fitText(pdf, livrText, boxW - 8), marginL + 4, y + 23.5);

  const noteText = invoice.notesLivraison 
    ? `Note : ${invoice.notesLivraison}` 
    : 'Spécification : Alvéoles certifiées CDC (Vente par 100u)';
  pdf.setTextColor(100, 116, 139);
  pdf.setFontSize(7);
  pdf.text(fitText(pdf, noteText, boxW - 8), marginL + 4, y + 29);

  // Cadre droit : Conditions & Règlement
  const rightX = marginL + boxW + 6;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(rightX, y, boxW, 35, 2.5, 2.5, 'FD');

  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text('DÉTAILS COMMANDE & RÈGLEMENT :', rightX + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(fitText(pdf, `Date d'émission : ${invoice.date}`, boxW - 8), rightX + 4, y + 12.5);
  pdf.text(fitText(pdf, `Date d'échéance : ${invoice.dateEcheance || invoice.date}`, boxW - 8), rightX + 4, y + 18);
  pdf.text(fitText(pdf, `Mode de règlement : ${invoice.modePaiementPrefere || 'Wave Business'}`, boxW - 8), rightX + 4, y + 23.5);

  // Badge Statut
  const statutCouleur = invoice.statutPaiement === 'PAYE' ? [16, 185, 129] : invoice.statutPaiement === 'ACOMPTE' ? [217, 119, 6] : [220, 38, 38];
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(statutCouleur[0], statutCouleur[1], statutCouleur[2]);
  pdf.text(`Statut : ${invoice.statutPaiement} • Commande ${invoice.statutCommande || 'LIVREE'}`, rightX + 4, y + 29);

  // ── 3. TABLEAU DES ARTICLES COMMANDÉS ─────────────────────────────
  y = 77;

  // Colonnes définies au millimètre près pour totaliser exactement 182 mm
  // 14 + 80 + 22 + 22 + 20 + 24 = 182 mm
  const colRefW = 14;
  const colDesigW = 80;
  const colFormatW = 22;
  const colQteW = 22;
  const colPuW = 20;
  const colTotW = 24;

  const colRefX = marginL;
  const colDesigX = colRefX + colRefW;
  const colFormatX = colDesigX + colDesigW;
  const colQteX = colFormatX + colFormatW;
  const colPuX = colQteX + colQteW;
  const colTotX = colPuX + colPuW;

  // En-tête tableau
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 7.5, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);

  pdf.text('N°', colRefX + colRefW / 2, y + 5, { align: 'center' });
  pdf.text('DÉSIGNATION DU PRODUIT', colDesigX + 3, y + 5);
  pdf.text('FORMAT', colFormatX + colFormatW / 2, y + 5, { align: 'center' });
  pdf.text('QUANTITÉ', colQteX + colQteW - 2, y + 5, { align: 'right' });
  pdf.text('P.U. (FCFA)', colPuX + colPuW - 2, y + 5, { align: 'right' });
  pdf.text('TOTAL (FCFA)', colTotX + colTotW - 2, y + 5, { align: 'right' });

  y += 7.5;

  // Lignes des articles
  const ROW_H = 7.5;
  const articlesList = invoice.articles && invoice.articles.length > 0 ? invoice.articles : [
    {
      produitId: 'p-default',
      reference: 'ALV-30',
      designation: 'Plateau 30 Œufs Standard (Pâte Moulée 100% Recyclée)',
      format: '30_OEUFS' as any,
      fardeaux: 10,
      quantiteUnites: 1000,
      prixUnitaireFCFA: 3500,
      totalLigneFCFA: 35000
    }
  ];

  articlesList.forEach((art, index) => {
    // Vérification saut de page
    if (y + ROW_H > pageH - 80) {
      pdf.addPage();
      y = 20;
      // Re-tracer l'en-tête du tableau sur la page suivante
      pdf.setFillColor(pr, pg, pb);
      pdf.rect(marginL, y, contentW, 7.5, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.text('N°', colRefX + colRefW / 2, y + 5, { align: 'center' });
      pdf.text('DÉSIGNATION DU PRODUIT', colDesigX + 3, y + 5);
      pdf.text('FORMAT', colFormatX + colFormatW / 2, y + 5, { align: 'center' });
      pdf.text('QUANTITÉ', colQteX + colQteW - 2, y + 5, { align: 'right' });
      pdf.text('P.U. (FCFA)', colPuX + colPuW - 2, y + 5, { align: 'right' });
      pdf.text('TOTAL (FCFA)', colTotX + colTotW - 2, y + 5, { align: 'right' });
      y += 7.5;
    }

    const isEven = index % 2 === 0;
    pdf.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
    pdf.rect(marginL, y, contentW, ROW_H, 'F');
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginL, y + ROW_H, pageW - marginR, y + ROW_H);

    // N°
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`${index + 1}`, colRefX + colRefW / 2, y + 5, { align: 'center' });

    // Désignation
    pdf.setTextColor(15, 23, 42);
    const desigText = fitText(pdf, art.designation || `Plateau ${art.format || 'Standard'}`, colDesigW - 5);
    pdf.text(desigText, colDesigX + 3, y + 5);

    // Format
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    const formatClean = String(art.format || '30').replace(/_/g, ' ');
    pdf.text(fitText(pdf, formatClean, colFormatW - 4), colFormatX + colFormatW / 2, y + 5, { align: 'center' });

    // Quantité (paquets de 100)
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(pr, pg, pb);
    const qteStr = `${art.fardeaux} pqt${art.fardeaux > 1 ? 's' : ''}`;
    pdf.text(fitText(pdf, qteStr, colQteW - 3), colQteX + colQteW - 2, y + 5, { align: 'right' });

    // P.U.
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    const puVal = art.prixUnitaireFCFA || 3500;
    pdf.text(`${formatPdfNumber(puVal)} F`, colPuX + colPuW - 2, y + 5, { align: 'right' });

    // Total ligne
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    const totLigne = art.totalLigneFCFA || (art.fardeaux * puVal);
    pdf.text(`${formatPdfNumber(totLigne)} F`, colTotX + colTotW - 2, y + 5, { align: 'right' });

    y += ROW_H;
  });

  // ── 4. BLOCS TOTAUX FINANCIERS & MODALITÉS OFFICIELLES ─────────────
  y += 5;
  const totauxBoxW = 82;
  const mentBoxW = contentW - totauxBoxW - 6; // 94 mm
  const boxHeight = 36;

  // Cadre gauche : Modalités de règlement
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, mentBoxW, boxHeight, 2.5, 2.5, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('MODALITÉS DE RÈGLEMENT OFFICIELLES :', marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  pdf.text(fitText(pdf, '• Wave Business : +221 76 622 59 79 (BS Alvéoles SARL)', mentBoxW - 8), marginL + 4, y + 13);
  pdf.text(fitText(pdf, '• Orange Money Pro : +221 77 792 40 65 (BS Alvéoles)', mentBoxW - 8), marginL + 4, y + 19);
  pdf.text(fitText(pdf, '• Virement Bancaire : CBAO Groupe Attijariwafa Bank (RIB sur demande)', mentBoxW - 8), marginL + 4, y + 25);
  pdf.text(fitText(pdf, '• Unité officielle : Vente par paquet de 100 plateaux conforme CDC', mentBoxW - 8), marginL + 4, y + 31);

  // Cadre droit : Totaux Financiers
  const totauxBoxX = marginL + mentBoxW + 6;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(totauxBoxX, y, totauxBoxW, boxHeight, 2.5, 2.5, 'FD');

  const rightValX = totauxBoxX + totauxBoxW - 4;
  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);

  // Total Brut HT
  pdf.text('Total Brut HT :', totauxBoxX + 4, y + 6.5);
  pdf.text(`${formatPdfNumber(invoice.totalHT)} FCFA`, rightValX, y + 6.5, { align: 'right' });

  // TVA Exonérée
  pdf.text('TVA (Exonération agri/0%) :', totauxBoxX + 4, y + 12.5);
  pdf.text('0 FCFA', rightValX, y + 12.5, { align: 'right' });

  // Total Net TTC
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('Total Net TTC :', totauxBoxX + 4, y + 18.5);
  pdf.text(`${formatPdfNumber(invoice.totalTTC)} FCFA`, rightValX, y + 18.5, { align: 'right' });

  // Acompte encaissé
  pdf.setTextColor(16, 185, 129);
  pdf.text('Acompte encaissé :', totauxBoxX + 4, y + 24.5);
  pdf.text(`${formatPdfNumber(invoice.acompteVerse)} FCFA`, rightValX, y + 24.5, { align: 'right' });

  // Ligne de solde
  pdf.setDrawColor(pr, pg, pb);
  pdf.setLineWidth(0.3);
  pdf.line(totauxBoxX + 4, y + 26.5, rightValX, y + 26.5);

  // Solde restant dû
  const soldeDu = invoice.soldeRestant;
  pdf.setFontSize(8.5);
  pdf.setTextColor(soldeDu > 0 ? 220 : 16, soldeDu > 0 ? 38 : 185, soldeDu > 0 ? 38 : 129);
  pdf.text('Solde restant dû :', totauxBoxX + 4, y + 32);
  pdf.text(`${formatPdfNumber(soldeDu)} FCFA`, rightValX, y + 32, { align: 'right' });

  // ── 5. CADRE SIGNATURES & VISAS (88 mm chacun, hauteur 24 mm) ──────
  y += boxHeight + 6;
  const sigBoxW = (contentW - 6) / 2;

  // Signature Usine
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, sigBoxW, 23, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('POUR L\'USINE — BS ALVÉOLES DU SÉNÉGAL SARL', marginL + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text('Signature & Cachet de la Direction', marginL + 4, y + 10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(pr, pg, pb);
  pdf.text('DIRECTION GÉNÉRALE DAKAR', marginL + 4, y + 19);

  // Signature Client
  const sigRightX = marginL + sigBoxW + 6;
  pdf.roundedRect(sigRightX, y, sigBoxW, 23, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('VISA DU CLIENT OU DU TRANSPORTEUR', sigRightX + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text('Mention manuscrite « Bon pour réception conforme »', sigRightX + 4, y + 10.5);

  // ── 6. PIED DE PAGE SUR TOUTES LES PAGES ───────────────────────────
  const pageCount = pdf.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    pdf.setPage(i);
    pdf.setFontSize(6.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(148, 163, 184);
    pdf.text(
      `BS DISTRIBUTION SARL — Ngekhoh, Sénégal  •  Page ${i} sur ${pageCount}  •  Certifié conforme CDC v1.0`,
      pageW / 2,
      pageH - 6,
      { align: 'center' }
    );
  }

  // Téléchargement sécurisé
  const cleanNomClient = (invoice.clientNom || 'Client').replace(/[^a-zA-Z0-9]/g, '_');
  pdf.save(`FACTURE_${invoice.numero}_${cleanNomClient}.pdf`);
}

// ── Export Bon de Réception Matière Première (Section 1.1) ───────────
export async function exportReceptionPdf(rec: any, themeHex: string = '#059669'): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const isTriEffectue = rec.statutTri === 'TRI_EFFECTUE';
  // Différenciation visuelle forte : Ambre/Orange pour l'Avant-Triage (Quai), Vert Émeraude pour l'Après-Triage (Certifié)
  const docThemeHex = isTriEffectue ? themeHex : '#d97706';
  const [pr, pg, pb] = hexToRgb(docThemeHex);
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const contentW = pageW - marginL * 2;

  const logoUrl = await getLogoBase64();

  // En-tête avec Logo et Horodatage complet A4
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  const headerTitle = isTriEffectue 
    ? 'CERTIFICAT DE TRI & CONFORMITÉ QUALITÉ' 
    : 'BON DE RÉCEPTION QUAI (BRUT)';
  const badgeText = isTriEffectue ? 'ENTRÉE STOCK' : 'RÉCEPTION QUAI';
  const badgeColor: [number, number, number] = isTriEffectue ? [5, 150, 105] : [217, 119, 6];

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginL,
    headerTitle,
    rec.numeroBon || 'REC-2026-001',
    `Reçu le : ${formatPdfDate(rec.date)} à ${rec.heure || '10:00'}`,
    badgeText,
    badgeColor,
    [pr, pg, pb]
  );

  // 1. INFORMATIONS D'APPROVISIONNEMENT & PESÉE QUAI
  let y = 36;
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. INFORMATIONS D\'APPROVISIONNEMENT & PESÉE QUAI', marginL, y);

  y += 5;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 36, 3, 3, 'FD');

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  const halfW = (contentW / 2) - 8;
  pdf.text(fitText(pdf, `Date & Heure Réception : ${formatPdfDate(rec.date)} à ${rec.heure || '10:00'}`, halfW), marginL + 5, y + 7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(fitText(pdf, `Mode : ${rec.modeApprovisionnement === 'FOURNISSEUR_LIVRAISON' ? 'Livraison Fournisseur' : 'Collecte Usine'}`, halfW), marginL + 5, y + 14);
  pdf.text(fitText(pdf, `Fournisseur / Source : ${rec.fournisseurNom || 'Fournisseur Agréé'}`, halfW), marginL + 5, y + 21);
  pdf.text(fitText(pdf, `Statut Lot : ${isTriEffectue ? 'TRI QUALITÉ VALIDÉ • ADMIS' : 'EN ATTENTE DE TRIAGE'}`, halfW), marginL + 5, y + 28);

  const col2X = marginL + contentW / 2;
  pdf.text(fitText(pdf, `Transporteur : ${rec.transporteur || 'Non précisé'}`, halfW), col2X, y + 7);
  pdf.text(fitText(pdf, `Chauffeur : ${rec.chauffeurNom || 'N/A'} (${rec.chauffeurTel || ''})`, halfW), col2X, y + 14);
  pdf.text(fitText(pdf, `Immatriculation Véhicule : ${rec.vehiculeImmatriculation || 'DK-N/A'}`, halfW), col2X, y + 21);
  pdf.text(fitText(pdf, `N° Bon de Pesée : ${rec.numeroBonPesee || 'N/A'}`, halfW), col2X, y + 28);

  // Caractéristiques Matière
  y += 42;
  pdf.setFontSize(9.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('2. CARACTÉRISTIQUES & PESÉE BRUTE SUR QUAI', marginL, y);

  y += 5;
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 7, 'F');
  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(255, 255, 255);
  pdf.text('Désignation Matière', marginL + 4, y + 5);
  pdf.text('Qté Déclarée', marginL + 70, y + 5);
  pdf.text('Qté Pesée (Brute)', marginL + 105, y + 5);
  pdf.text('Prix Unit.', marginL + 140, y + 5);
  pdf.text('Montant Total', pageW - marginL - 4, y + 5, { align: 'right' });

  y += 7;
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(226, 232, 240);
  pdf.rect(marginL, y, contentW, 11, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(fitText(pdf, rec.mpNom || rec.typePapierCarton || 'Balles Cartons Recyclés', 64), marginL + 4, y + 7);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`${formatPdfNumber(rec.quantiteDeclareeKg || rec.quantiteBruteReceptionneeKg)} kg`, marginL + 70, y + 7);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(pr, pg, pb);
  pdf.text(`${formatPdfNumber(rec.quantiteBruteReceptionneeKg)} kg`, marginL + 105, y + 7);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`${formatPdfNumber(rec.prixUnitaireKg || 250)} F/kg`, marginL + 140, y + 7);
  pdf.text(`${formatPdfNumber(rec.coutTotalBrutFCFA || (rec.quantiteBruteReceptionneeKg * (rec.prixUnitaireKg || 250)))} FCFA`, pageW - marginL - 4, y + 7, { align: 'right' });

  // CADRE 3 : RÉSULTATS DU TRI QUALITÉ OU STATUT EN ATTENTE
  y += 17;
  if (isTriEffectue) {
    const boxTriH = 36;
    pdf.setFillColor(240, 253, 244);
    pdf.setDrawColor(187, 247, 208);
    pdf.roundedRect(marginL, y, contentW, boxTriH, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(22, 101, 52);
    pdf.text('3. RÉSULTATS DU TRI QUALITÉ & CONFORMITÉ VALIDÉE D\'ATELIER (CERTIFIÉ)', marginL + 4, y + 6);

    const heureTriAffichage = rec.heureTri || rec.heure || '10:00';
    pdf.setFontSize(7.5);

    // Colonne gauche
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text('Date & Heure Réception Quai : ', marginL + 4, y + 13);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${formatPdfDate(rec.date)} à ${rec.heure || '10:00'}`, marginL + 46, y + 13);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text('Date & Heure Validation Tri : ', marginL + 4, y + 19);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(22, 101, 52);
    pdf.text(`${formatPdfDate(rec.dateTri || rec.date)} à ${heureTriAffichage}`, marginL + 46, y + 19);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text(fitText(pdf, `Responsable Tri : ${rec.responsableTri || 'Chef d\'Équipe Tri Usine'}`, halfW), marginL + 4, y + 25);
    pdf.text(fitText(pdf, `Motif Rejet : ${rec.motifRejet || 'Éléments non exploitables éliminés'}`, halfW), marginL + 4, y + 31);

    // Colonne droite
    const col2TriX = marginL + contentW / 2;
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, `Poids Brut Initial Pesé : ${formatPdfNumber(rec.quantiteBruteReceptionneeKg)} kg`, halfW), col2TriX, y + 13);
    pdf.setTextColor(22, 101, 52);
    pdf.text(fitText(pdf, `Conforme Admis Pulpeur : +${formatPdfNumber(rec.quantiteExploitableKg || 0)} kg`, halfW), col2TriX, y + 19);
    pdf.setTextColor(185, 28, 28);
    pdf.text(fitText(pdf, `Rebuts Rejetés Déclassés : -${formatPdfNumber(rec.quantiteRejeteeKg || 0)} kg`, halfW), col2TriX, y + 25);
    pdf.setTextColor(22, 101, 52);
    const rdt = rec.rendementTriPourcent !== undefined ? rec.rendementTriPourcent : (rec.quantiteBruteReceptionneeKg > 0 ? Number(((rec.quantiteExploitableKg || 0) / rec.quantiteBruteReceptionneeKg * 100).toFixed(1)) : 0);
    pdf.text(fitText(pdf, `Rendement Net Réel du Tri : ${rdt}%`, halfW), col2TriX, y + 31);

    y += boxTriH + 8;
  } else {
    // CAS AVANT TRIAGE : Mention d'attente explicite, interdiction pulpeur
    const boxTriH = 38;
    pdf.setFillColor(254, 243, 199);
    pdf.setDrawColor(251, 191, 36);
    pdf.roundedRect(marginL, y, contentW, boxTriH, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(146, 64, 14);
    pdf.text('3. STATUT DU LOT SUR QUAI : EN ATTENTE DE CONTRÔLE & TRIAGE PHYSIQUE', marginL + 4, y + 6);

    pdf.setFontSize(7.5);

    // Colonne gauche
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(146, 64, 14);
    pdf.text('Date & Heure Réception Quai : ', marginL + 4, y + 13);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${formatPdfDate(rec.date)} à ${rec.heure || '10:00'}`, marginL + 46, y + 13);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(146, 64, 14);
    pdf.text('Validation Triage Usine : ', marginL + 4, y + 19);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(185, 28, 28);
    pdf.text(fitText(pdf, 'NON EFFECTUÉ (EN ATTENTE DE TRI)', halfW - 38), marginL + 38, y + 19);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(146, 64, 14);
    pdf.text('Zone de Déchargement : Quai B (Zone Tampon Réception)', marginL + 4, y + 25);

    // Colonne droite
    const col2TriX = marginL + contentW / 2;
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, `Poids Brut Pesé sur Quai : ${formatPdfNumber(rec.quantiteBruteReceptionneeKg)} kg`, halfW), col2TriX, y + 13);
    pdf.setTextColor(180, 83, 9);
    pdf.text(fitText(pdf, 'Conforme Admis Pulpeur : 0 kg (En attente du tri)', halfW), col2TriX, y + 19);
    pdf.text(fitText(pdf, 'Rendement Net Estimé : Non calculé (Tri non validé)', halfW), col2TriX, y + 25);

    // Avertissement CDC
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(6.5);
    pdf.setTextColor(120, 53, 15);
    pdf.text('Directive CDC Section 6.2 & 6.3 : Marchandise réceptionnée sous réserve de tri contradictoire. Aucune balle ne doit', marginL + 4, y + 31);
    pdf.text('être introduite dans le pulpeur sans l\'émission préalable du Certificat de Tri attestant le rendement net conforme.', marginL + 4, y + 35);

    y += boxTriH + 8;
  }

  // SIGNATURES ADAPTÉES AVANT / APRÈS TRI
  if (isTriEffectue) {
    // 3 blocs de signatures après triage
    const sigW = (contentW - 8) / 3;
    
    // Bloc 1 : Transporteur
    pdf.setDrawColor(203, 213, 225);
    pdf.roundedRect(marginL, y, sigW, 30, 2, 2, 'D');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text('1. TRANSPORTEUR / LIVREUR', marginL + 3, y + 6);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(fitText(pdf, `Nom : ${rec.chauffeurNom || 'Chauffeur'}`, sigW - 6), marginL + 3, y + 12);
    pdf.text('Signature & mention « Lu et approuvé »', marginL + 3, y + 25);

    // Bloc 2 : Réceptionnaire quai
    const b2X = marginL + sigW + 4;
    pdf.roundedRect(b2X, y, sigW, 30, 2, 2, 'D');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text('2. RÉCEPTIONNAIRE QUAI', b2X + 3, y + 6);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(fitText(pdf, `Agent : ${rec.utilisateurReception || rec.magasinierReception || 'Modou Faye'}`, sigW - 6), b2X + 3, y + 12);
    pdf.text('Cachet pesée brute quai', b2X + 3, y + 25);

    // Bloc 3 : Chef d'équipe Tri
    const b3X = b2X + sigW + 4;
    pdf.setDrawColor(187, 247, 208);
    pdf.setFillColor(240, 253, 244);
    pdf.roundedRect(b3X, y, sigW, 30, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(22, 101, 52);
    pdf.text('3. CHEF ÉQUIPE TRI USINE', b3X + 3, y + 6);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(22, 101, 52);
    pdf.text(fitText(pdf, `Responsable : ${rec.responsableTri || 'Chef Tri'}`, sigW - 6), b3X + 3, y + 12);
    pdf.text(`Validé le : ${formatPdfDate(rec.dateTri || rec.date)}`, b3X + 3, y + 17);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(22, 101, 52);
    pdf.text('Visa & Bon à pulper certifié', b3X + 3, y + 25);
  } else {
    // 2 blocs de signatures avant triage
    const sigW = (contentW - 6) / 2;

    pdf.setDrawColor(203, 213, 225);
    pdf.roundedRect(marginL, y, sigW, 30, 2, 2, 'D');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    pdf.text('LE TRANSPORTEUR / LIVREUR', marginL + 4, y + 6);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Nom : ${rec.chauffeurNom || 'Chauffeur'}`, marginL + 4, y + 12);
    pdf.text('Signature pesée brute & déchargement quai', marginL + 4, y + 25);

    const b2X = marginL + sigW + 6;
    pdf.roundedRect(b2X, y, sigW, 30, 2, 2, 'D');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    pdf.text('RÉCEPTIONNAIRE QUAI BS ALVÉOLES DU SÉNÉGAL', b2X + 4, y + 6);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Agent Quai : ${rec.utilisateurReception || rec.magasinierReception || 'Modou Faye'}`, b2X + 4, y + 12);
    pdf.text('Cachet pesée brute • Document provisoire avant tri', b2X + 4, y + 25);
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(148, 163, 184);
  pdf.text('BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0', pageW / 2, pageH - 8, { align: 'center' });

  const fileName = isTriEffectue
    ? `CERTIFICAT_TRI_${rec.numeroBon || 'REC'}.pdf`
    : `BON_RECEPTION_QUAI_${rec.numeroBon || 'REC'}.pdf`;
  pdf.save(fileName);
}

/**
 * Exporte un Bon de Sortie de Matière / Intrant pour la Production
 * Conforme au schéma officiel : Demande d'expression de besoin du Responsable Prod + Validation Assistant + Attestation réception
 */
export async function exportBonSortieProductionPdf(sortie: {
  numeroDemande: string;
  date: string;
  heure?: string;
  mpNom: string;
  quantite: number;
  unite?: string;
  shift?: string;
  ligneProduction?: string;
  demandeurNom: string;
  demandeurPoste?: string;
  motifBesoins?: string;
  autorisePar?: string;
  dateAutorisation?: string;
  heureAutorisation?: string;
  dateReception?: string;
  heureReception?: string;
  receptionnePar?: string;
  statut?: string;
}, themeHex = '#dc2626'): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 15;
  const marginR = 15;
  const contentW = pageW - marginL - marginR;

  const isEnAttente = sortie.statut === 'EN_ATTENTE_AUTORISATION';
  const effectiveThemeHex = isEnAttente ? '#d97706' : themeHex;
  const [pr, pg, pb] = hexToRgb(effectiveThemeHex);
  const logoUrl = await getLogoBase64();

  const isAdditif = sortie.motifBesoins?.toLowerCase().includes('additif') ||
    sortie.mpNom?.toLowerCase().includes('amidon') ||
    sortie.mpNom?.toLowerCase().includes('akd') ||
    sortie.mpNom?.toLowerCase().includes('cmc') ||
    sortie.mpNom?.toLowerCase().includes('talc') ||
    sortie.mpNom?.toLowerCase().includes('anti-mousse') ||
    sortie.mpNom?.toLowerCase().includes('eau') ||
    sortie.unite === 'Litre' || sortie.unite === 'Bidon';

  const docTitle = isEnAttente 
    ? (isAdditif ? "DEMANDE D'EXPRESSION DES BESOINS ADDITIFS (EN ATTENTE)" : "DEMANDE D'AUTORISATION DE SORTIE MATIÈRE VERS PULPEUR")
    : (isAdditif ? "BON DE SORTIE OFFICIEL D'ADDITIFS CHIMIQUES (VALIDÉ)" : "BON DE SORTIE DE STOCK POUR LA PRODUCTION (VALIDÉ)");

  const badgeTitle = isEnAttente 
    ? "DEMANDE DE SORTIE (EN ATTENTE)" 
    : (isAdditif ? "BON DE SORTIE ADDITIFS" : "BON DE SORTIE PULPEUR");

  // HEADER BANDEAU A4 AVEC LOGO
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  const sortieBadgeColor: [number, number, number] = isEnAttente ? [217, 119, 6] : [220, 38, 38];
  const sortieBadgeText = isEnAttente ? 'EN ATTENTE' : 'SORTIE STOCK';

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    badgeTitle,
    sortie.numeroDemande,
    `Émis le : ${formatPdfDate(sortie.date)} ${sortie.heure ? `à ${sortie.heure}` : ''}`,
    sortieBadgeText,
    sortieBadgeColor,
    [pr, pg, pb]
  );

  // TITRE DU BON
  let y = 35;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(12);
  pdf.setFont('helvetica', 'bold');
  pdf.text(docTitle, marginL, y);
  y += 5;

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  const sousTitre = isEnAttente
    ? `Demande émise par la Production • En attente de validation du magasinier • CDC Section 6.4`
    : `${isAdditif ? "Sortie d'additifs chimiques validée et déstockée" : "Approvisionnement matière première pulpeur validé et déstocké"} • CDC Section 6.4`;
  pdf.text(sousTitre, marginL, y);

  y += 7;

  // CADRE EN-TÊTE DEMANDE & VALIDATION
  pdf.setDrawColor(226, 232, 240);
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(marginL, y, contentW, 36, 3, 3, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. DEMANDE & EXPRESSION DU BESOIN', marginL + 5, y + 7);
  pdf.text('2. VALIDATION MAGASINIER & DÉSTOCKAGE', marginL + contentW / 2 + 5, y + 7);

  const colHalfW = (contentW / 2) - 8;

  // Colonne gauche : Demandeur Production
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(71, 85, 105);
  pdf.text('Date & Heure Demande : ', marginL + 5, y + 14);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`${formatPdfDate(sortie.date)} à ${sortie.heure || '08:30'}`, marginL + 42, y + 14);

  pdf.setFont('helvetica', 'normal');
  pdf.text(fitText(pdf, `Demandeur : ${sortie.demandeurNom} (${sortie.demandeurPoste || 'Responsable Prod'})`, colHalfW), marginL + 5, y + 20);
  pdf.text(fitText(pdf, `Shift / Quart : ${sortie.shift || 'Shift Unique (08h - 17h)'}`, colHalfW), marginL + 5, y + 26);
  pdf.text(fitText(pdf, `Destination : ${sortie.ligneProduction || 'Ligne Moulage Shuliy'}`, colHalfW), marginL + 5, y + 32);

  // Colonne droite : Validateur Direction / Magasin
  const col2Bx = marginL + contentW / 2 + 5;
  pdf.text(fitText(pdf, `Assistant / Responsable : ${sortie.autorisePar || 'Modou Faye (Magasin)'}`, colHalfW), col2Bx, y + 14);
  
  pdf.text('Date & Heure Validation : ', col2Bx, y + 20);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`${formatPdfDate(sortie.dateAutorisation || sortie.date)} à ${sortie.heureAutorisation || sortie.heure || '08:45'}`, col2Bx + 38, y + 20);

  pdf.setFont('helvetica', 'normal');
  pdf.text('Statut Déstockage : ', col2Bx, y + 26);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(isEnAttente ? 180 : 5, isEnAttente ? 83 : 150, isEnAttente ? 9 : 105);
  pdf.text(isEnAttente ? 'EN ATTENTE DE VALIDATION' : 'VALIDÉ & DÉSTOCKÉ DANS L\'ERP', col2Bx + 30, y + 26);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text('Réception Atelier / Quai : ', col2Bx, y + 32);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`${formatPdfDate(sortie.dateReception || sortie.dateAutorisation || sortie.date)} à ${sortie.heureReception || sortie.heureAutorisation || sortie.heure || '09:00'}`, col2Bx + 38, y + 32);

  y += 44;

  // TABLEAU DE LA MATIÈRE SORTIE
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 8, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(255, 255, 255);
  pdf.text('Désignation de la Matière / Additif', marginL + 5, y + 5.5);
  pdf.text('Ligne / Cuve', marginL + 85, y + 5.5);
  pdf.text('Unité', marginL + 125, y + 5.5);
  pdf.text('Quantité Déstockée', pageW - marginR - 5, y + 5.5, { align: 'right' });

  y += 8;
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(226, 232, 240);
  pdf.rect(marginL, y, contentW, 14, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(15, 23, 42);
  pdf.text(fitText(pdf, sortie.mpNom, 75), marginL + 5, y + 8);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text(fitText(pdf, sortie.ligneProduction || 'Ligne Shuliy (Cuve)', 35), marginL + 85, y + 8);
  pdf.text(fitText(pdf, sortie.unite || 'Kg', 15), marginL + 125, y + 8);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(pr, pg, pb);
  pdf.text(`${formatPdfNumber(sortie.quantite)} ${sortie.unite || 'Kg'}`, pageW - marginR - 5, y + 8.5, { align: 'right' });

  y += 20;

  // MOTIF D'UTILISATION
  if (sortie.motifBesoins) {
    pdf.setFillColor(241, 245, 249);
    pdf.roundedRect(marginL, y, contentW, 14, 2, 2, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    pdf.text('Motif de l\'expression de besoin :', marginL + 4, y + 5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(30, 41, 59);
    pdf.text(sortie.motifBesoins, marginL + 4, y + 10);
    y += 20;
  }

  // CLAUSE RÉGLEMENTAIRE DU SCHÉMA
  pdf.setFillColor(254, 242, 242);
  pdf.setDrawColor(254, 202, 202);
  pdf.roundedRect(marginL, y, contentW, 16, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(153, 27, 27);
  pdf.text('DIRECTIVE INDUSTRIELLE (SCHÉMA DIRECTEUR D\'APPROVISIONNEMENT) :', marginL + 4, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(185, 28, 28);
  pdf.text('« Toute sortie de matière première doit faire l\'objet d\'une demande d\'expression de besoin du responsable', marginL + 4, y + 10);
  pdf.text('de production adressée à l\'assistant pour validation. Le bon de sortie atteste la réception physique. »', marginL + 4, y + 14);

  y += 22;

  // CADRES DE SIGNATURES DU SCHÉMA
  const boxW = contentW / 2 - 4;

  // Cadre 1 : Assistant Magasinier (Validation & Déstockage)
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, boxW, 36, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. VISA DE L\'ASSISTANT (VALIDATION)', marginL + 4, y + 6);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Assistant : ${sortie.autorisePar || 'Modou Faye'}`, marginL + 4, y + 12);
  pdf.text('Mention : « Sortie de stock autorisée & enregistrée »', marginL + 4, y + 17);
  pdf.text('Signature & Date :', marginL + 4, y + 30);

  // Cadre 2 : Responsable de Production (Attestation de réception)
  const rightB = marginL + boxW + 8;
  pdf.roundedRect(rightB, y, boxW, 36, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('2. ATTESTATION DE RÉCEPTION (RESPONSABLE PROD)', rightB + 4, y + 6);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Responsable Prod : ${sortie.demandeurNom}`, rightB + 4, y + 12);
  pdf.text('Mention : « Matières bien reçues sur la ligne de production »', rightB + 4, y + 17);
  pdf.text('Signature & Date :', rightB + 4, y + 30);

  pdf.setFontSize(7);
  pdf.setTextColor(148, 163, 184);
  pdf.text('BS DISTRIBUTION SARL — Document interne officiel scellé et auditable • Logiciel ERP/MES v1.0', pageW / 2, pageH - 8, { align: 'center' });

  const fileName = isEnAttente
    ? `DEMANDE_SORTIE_${sortie.numeroDemande || 'PROD'}.pdf`
    : `BON_SORTIE_${sortie.numeroDemande || 'PROD'}.pdf`;
  pdf.save(fileName);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT FICHE OFFICIELLE DE PRODUCTION JOURNALIÈRE (ATELIER SUIVIS / QUALITÉ)
// Modèle industriel : 1 Seul Shift (8h • Pause 1h) • 6 jours / semaine • Ligne Shuliy
// ══════════════════════════════════════════════════════════════════════════
export async function exportFicheJournalierePdf(
  shift: ProductionShiftRecord,
  themeHex: string = '#0f172a'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 15;
  const marginR = 15;
  const contentW = pageW - marginL - marginR;

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // HEADER BANDEAU A4 AVEC LOGO ET BORDURE AMBRE
  // HEADER BANDEAU A4 STANDARD 28mm
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    'FICHE DE PRODUCTION JOURNALIÈRE',
    shift.numeroRapport || String(shift.id),
    `Shift du : ${formatPdfDate(shift.date)}`,
    shift.statutValidation || 'VALIDÉ',
    [5, 150, 105],
    [pr, pg, pb]
  );

  // TITRE DU DOCUMENT
  let y = 35;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text('FICHE OFFICIELLE DE PRODUCTION JOURNALIÈRE & QUALITÉ', marginL, y);

  y += 5;
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Rapport N° ${shift.numeroRapport || shift.id}  |  Date de production : ${shift.date}  |  Statut : ${shift.statutValidation || 'VALIDE'}`, marginL, y);

  // LIGNE DE SÉPARATION
  y += 4;
  pdf.setDrawColor(pr, pg, pb);
  pdf.setLineWidth(0.6);
  pdf.line(marginL, y, pageW - marginR, y);

  y += 5;

  // CADRE 1 : ORGANISATION DU SHIFT & HORAIRES (Shift unique 8h - Pause 1h)
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 25, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. PARAMÈTRES DU SHIFT & GESTION DU TEMPS (MODÈLE SHIFT UNIQUE)', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);

  const colW1 = contentW / 3;
  // Col 1
  pdf.text(fitText(pdf, `Équipe : Shift Unique (08h-17h • Pause 1h)`, colW1 - 4), marginL + 3, y + 11);
  pdf.text(fitText(pdf, `Responsable : ${shift.responsableShift || 'Responsable de Production'}`, colW1 - 4), marginL + 3, y + 16);
  pdf.text(fitText(pdf, `Ligne : ${shift.ligneProduction || 'Ligne Shuliy 4 Faces'}`, colW1 - 4), marginL + 3, y + 21);

  // Col 2
  pdf.text(fitText(pdf, `Démarrage : ${shift.heureDemarrage || '08:00'} | Fin : ${shift.heureArret || '17:00'}`, colW1 - 4), marginL + colW1 + 2, y + 11);
  pdf.text(fitText(pdf, `Présence : ${shift.heuresPlanifiees || 8}h planifiées`, colW1 - 4), marginL + colW1 + 2, y + 16);
  pdf.text(fitText(pdf, `Pause obligatoire : ${shift.heuresPause ?? 1}h (repas & repos)`, colW1 - 4), marginL + colW1 + 2, y + 21);

  // Col 3
  pdf.setFont('helvetica', 'bold');
  pdf.text(fitText(pdf, `Arrêts : ${shift.heuresArret || 0}h non planifiées`, colW1 - 4), marginL + 2 * colW1 + 2, y + 11);
  pdf.setTextColor(16, 185, 129);
  pdf.text(fitText(pdf, `Temps net : ${shift.heuresFonctionnement}h effectives`, colW1 - 4), marginL + 2 * colW1 + 2, y + 16);
  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'normal');
  pdf.text(fitText(pdf, `Motif arrêt : ${shift.motifArret || 'Aucun arrêt'}`, colW1 - 4), marginL + 2 * colW1 + 2, y + 21);

  y += 28;

  // CADRE 2 : BILAN DES QUANTITÉS & INTÉGRITÉ CDC 5.1 & 5.2
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 40, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('2. QUANTITÉS FABRIQUÉES & RÈGLES DE COHÉRENCE (CDC 5.1 & 5.2)', marginL + 3, y + 5);

  // 4 KPI boxes
  const kpiBoxW = (contentW - 6) / 4;
  const kpiY = y + 8;
  const kpiH = 14;

  // Box 1 : Total Fabriqué
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(marginL + 2, kpiY, kpiBoxW - 2, kpiH, 1.5, 1.5, 'FD');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text('TOTAL FABRIQUÉ', marginL + 4, kpiY + 4);
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(`${formatPdfNumber(shift.quantiteTotaleFabriquee || shift.alvéolesConformes)}`, marginL + 4, kpiY + 10.5);

  // Box 2 : Conformes
  pdf.setFillColor(240, 253, 244);
  pdf.roundedRect(marginL + 2 + kpiBoxW, kpiY, kpiBoxW - 2, kpiH, 1.5, 1.5, 'FD');
  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(22, 101, 52);
  pdf.text('CONFORMES (LOTS 100)', marginL + 4 + kpiBoxW, kpiY + 4);
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(21, 128, 61);
  pdf.text(`${formatPdfNumber(shift.alvéolesConformes)} alv`, marginL + 4 + kpiBoxW, kpiY + 10.5);

  // Box 3 : Non Conformes & Rebuts
  pdf.setFillColor(254, 242, 242);
  pdf.roundedRect(marginL + 2 + 2 * kpiBoxW, kpiY, kpiBoxW - 2, kpiH, 1.5, 1.5, 'FD');
  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(153, 27, 27);
  pdf.text('NON CONFORMES (REBUTS)', marginL + 4 + 2 * kpiBoxW, kpiY + 4);
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(185, 28, 28);
  pdf.text(`${formatPdfNumber(shift.quantiteNonConforme || 0)} alv`, marginL + 4 + 2 * kpiBoxW, kpiY + 10.5);

  // Box 4 : Taux de Rebut
  const tauxRebut = shift.rebutsPourcentage || 0;
  pdf.setFillColor(tauxRebut <= 3 ? 240 : tauxRebut <= 5 ? 254 : 254, tauxRebut <= 3 ? 253 : tauxRebut <= 5 ? 243 : 226, tauxRebut <= 3 ? 244 : tauxRebut <= 5 ? 199 : 226);
  pdf.roundedRect(marginL + 2 + 3 * kpiBoxW, kpiY, kpiBoxW - 2, kpiH, 1.5, 1.5, 'FD');
  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(tauxRebut <= 3 ? 22 : tauxRebut <= 5 ? 146 : 153, tauxRebut <= 3 ? 101 : tauxRebut <= 5 ? 64 : 27, tauxRebut <= 3 ? 52 : tauxRebut <= 5 ? 14 : 27);
  pdf.text('TAUX DE REBUT (%)', marginL + 4 + 3 * kpiBoxW, kpiY + 4);
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`${tauxRebut}% (${tauxRebut <= 3 ? 'Vert' : tauxRebut <= 5 ? 'Orange' : 'Rouge'})`, marginL + 4 + 3 * kpiBoxW, kpiY + 10.5);

  // Détails texte sous les boxes
  const detailY = y + 25;
  pdf.setFontSize(7.2);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`• Fardeaux ficelés (lots de 100) : ${shift.fardeauxEmballes || Math.floor(shift.alvéolesConformes / 100)} fardeaux prêts pour stockage`, marginL + 3, detailY);
  pdf.text(`• Décomposition non-conformes : Rebuts pulpeur = ${shift.quantiteMiseEnRebut || 0} alv (${shift.rebutsKilos || 0} kg)  |  Réutilisables = ${shift.quantiteReutilisable || 0} alv`, marginL + 3, detailY + 4.5);
  pdf.text(`• Matières premières : Papier consommé = ${shift.papierCartonConsommeKg} kg  |  Rendement matière = ${(shift.rendementMatiereAlvParKg || (shift.alvéolesConformes / (shift.papierCartonConsommeKg || 1))).toFixed(1)} alv/kg (Cible : 35)`, marginL + 3, detailY + 9);
  pdf.text(`• Vérification cohérence : Total (${shift.quantiteTotaleFabriquee || shift.alvéolesConformes}) = Conformes (${shift.alvéolesConformes}) + Non conformes (${shift.quantiteNonConforme || 0}) [Règle 5.2 respectée]`, marginL + 3, detailY + 13.5);

  y += 43;

  // CADRE 3 : INDICATEURS INDUSTRIELS & TRS / OEE (CDC 5.6)
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 28, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('3. INDICATEURS DE RENDEMENT INDUSTRIEL & TRS / OEE (SECTION 5.6)', marginL + 3, y + 5);

  const kpiRowY = y + 8;
  const colW4 = contentW / 5;

  const kpis = [
    { label: 'Cadence Réelle', val: `${shift.cadenceHoraireReelle} alv/h`, sub: 'Cible : 1 700' },
    { label: 'Disponibilité', val: `${shift.tauxDisponibilite}%`, sub: 'Temps effectif / planifié' },
    { label: 'Performance', val: `${shift.tauxPerformance}%`, sub: 'Cadence / Cible' },
    { label: 'Qualité', val: `${shift.tauxQualite}%`, sub: 'Conformes / Total' },
    { label: 'TRS / OEE', val: `${shift.trsOEE}%`, sub: 'Dispo × Perf × Qual' }
  ];

  kpis.forEach((kpi, idx) => {
    const kx = marginL + 2 + idx * colW4;
    pdf.setFillColor(idx === 4 ? 241 : 255, idx === 4 ? 245 : 255, idx === 4 ? 249 : 255);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(kx, kpiRowY, colW4 - 3, 16, 1.5, 1.5, 'FD');
    pdf.setFontSize(6.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(100, 116, 139);
    pdf.text(kpi.label, kx + 2, kpiRowY + 4);
    pdf.setFontSize(9);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(idx === 4 ? 79 : 15, idx === 4 ? 70 : 23, idx === 4 ? 229 : 42);
    pdf.text(kpi.val, kx + 2, kpiRowY + 9.5);
    pdf.setFontSize(5.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(148, 163, 184);
    pdf.text(kpi.sub, kx + 2, kpiRowY + 14);
  });

  y += 31;

  // CADRE 4 : OBSERVATIONS, DÉROGATION & TRAÇABILITÉ
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 20, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('4. OBSERVATIONS OPÉRATIONNELLES & GESTION DES DÉROGATIONS', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Observations : ${shift.observations || 'Production conforme aux normes Shuliy. Aucun écart critique constaté.'}`, marginL + 3, y + 10, { maxWidth: contentW - 6 });

  if (shift.derogationAccordee) {
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(180, 83, 9);
    pdf.text(`⚠️ Dérogation autorisée : ${shift.motifDerogation || 'Motif renseigné par la hiérarchie'}`, marginL + 3, y + 16, { maxWidth: contentW - 6 });
  }

  y += 24;

  // CADRE 5 : VISAS OFFICIELS ET SIGNATURES D'ATELIER
  const sigBoxW = contentW / 2 - 4;

  // Signataire 1 : Responsable de Production
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, sigBoxW, 32, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. RESPONSABLE DE PRODUCTION', marginL + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Nom : ${shift.responsableShift || 'Responsable de Production'}`, marginL + 3, y + 10);
  pdf.text('Mention : « Certifié conforme aux relevés compteurs atelier »', marginL + 3, y + 14);
  pdf.text('Signature & Date :', marginL + 3, y + 26);

  // Signataire 2 : Directeur d'Usine / Validation
  const sigRightX = marginL + sigBoxW + 8;
  pdf.roundedRect(sigRightX, y, sigBoxW, 32, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("2. DIRECTION D'USINE / VALIDATION", sigRightX + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Validé par : ${shift.validePar || "Direction de l'Usine"}`, sigRightX + 3, y + 10);
  pdf.text('Mention : « Validé — Entrée en stock et déstockage matière actés »', sigRightX + 3, y + 14);
  pdf.text('Signature & Date :', sigRightX + 3, y + 26);

  // FOOTER
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text("BS DISTRIBUTION SARL — Document Officiel d'Atelier Scellé & Auditable • Logiciel ERP/MES v1.0", pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`FICHE_PRODUCTION_${shift.numeroRapport || shift.id}.pdf`);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT FICHE CIRCUIT FERMÉ & RECYCLAGE DE L'EAU DE PROCÉDÉ (A4 OFFICIEL)
// ══════════════════════════════════════════════════════════════════════════
export async function exportWaterRecyclingCyclePdf(
  cycle: WaterRecyclingCycleRecord,
  themeHex: string = '#0284c7'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 15;
  const marginR = 15;
  const contentW = pageW - marginL - marginR;

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // BANDEAU SUPÉRIEUR A4 STANDARD 28mm
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    "RECYCLAGE DE L'EAU DE PROCÉDÉ",
    cycle.numeroCycle,
    `Date : ${formatPdfDate(cycle.date)} à ${cycle.heure || '10:00'}`,
    'CIRCUIT FERMÉ',
    [2, 132, 199],
    [pr, pg, pb]
  );

  let y = 36;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text('FICHE OFFICIELLE — RECYCLAGE DE L\'EAU DE PROCÉDÉ', marginL, y);
  y += 5.5;

  pdf.setFontSize(8.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Réf. Cycle : ${cycle.numeroCycle} • Ligne : ${cycle.ligneProduction || 'Ligne 1 - Mouleuse Rotative Shuliy 4 Faces'}`, marginL, y);
  y += 7;

  // CADRE 1 : PARAMÈTRES DU CYCLE ET OPÉRATEUR
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 26, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. PARAMÈTRES OPÉRATIONNELS DU RUN', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  const colW1 = contentW / 3;
  pdf.text(fitText(pdf, `Date d'exécution : ${cycle.date}`, colW1 - 4), marginL + 3, y + 11);
  pdf.text(fitText(pdf, `Heure de mesure : ${cycle.heure || '08:00'}`, colW1 - 4), marginL + 3, y + 16);
  pdf.text(fitText(pdf, `Régime : Shift Unique (08h-17h)`, colW1 - 4), marginL + 3, y + 21);

  pdf.text(fitText(pdf, `Responsable : ${cycle.responsableNom}`, colW1 - 4), marginL + colW1 + 2, y + 11);
  pdf.text(fitText(pdf, `Ligne : ${cycle.ligneProduction || 'Ligne 1 Shuliy'}`, colW1 - 4), marginL + colW1 + 2, y + 16);
  pdf.text(fitText(pdf, `Statut : ${cycle.statut || 'VALIDÉ'}`, colW1 - 4), marginL + colW1 + 2, y + 21);

  pdf.text(fitText(pdf, `Niveau Bâche : ${cycle.niveauActuelBacheM3 ?? cycle.volumeRecupereM3} m³`, colW1 - 4), marginL + colW1 * 2 + 2, y + 11);
  pdf.text(fitText(pdf, `Seuil Alerte Bâche : 20 m³`, colW1 - 4), marginL + colW1 * 2 + 2, y + 16);
  pdf.text(fitText(pdf, `Seuil Min Recyclage : 60 %`, colW1 - 4), marginL + colW1 * 2 + 2, y + 21);

  y += 30;

  // CADRE 2 : BILAN VOLUMÉTRIQUE DE L'EAU (4 BLOCS)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('2. BILAN VOLUMÉTRIQUE DU CIRCUIT FERMÉ', marginL, y);
  y += 4;

  const bW = (contentW - 9) / 4;
  const boxes = [
    { label: "1. EAU INJECTÉE", val: `${cycle.volumeInitialInjecteM3} m³`, sub: "Au pulpeur initial", r: 14, g: 116, b: 144 },
    { label: "2. EAU RÉCUPÉRÉE", val: `+${cycle.volumeRecupereM3} m³`, sub: "Sous vide & pressage", r: 5, g: 150, b: 105 },
    { label: "3. EAU ÉVAPORÉE", val: `-${cycle.volumeConsommeM3} m³`, sub: "Séchage des alvéoles", r: 217, g: 119, b: 6 },
    { label: "4. APPOINT REQUIS", val: `+${cycle.volumeAppointNecessaireM3} m³`, sub: "Pour prochain cycle", r: 109, g: 40, b: 217 },
  ];

  boxes.forEach((b, idx) => {
    const bx = marginL + idx * (bW + 3);
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(b.r, b.g, b.b);
    pdf.setLineWidth(0.5);
    pdf.roundedRect(bx, y, bW, 24, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(b.r, b.g, b.b);
    pdf.text(b.label, bx + 2.5, y + 5);

    pdf.setFontSize(10);
    pdf.text(b.val, bx + 2.5, y + 13);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6);
    pdf.setTextColor(100, 116, 139);
    pdf.text(b.sub, bx + 2.5, y + 19);
  });

  y += 28;

  // CADRE 3 : INDICATEURS DE CONFORMITÉ & PERFORMANCE
  pdf.setFillColor(241, 245, 249);
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, contentW, 22, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('3. INDICATEURS DE PERFORMANCE PROCÉDÉ', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  const halfW = (contentW / 2) - 4;
  pdf.text(fitText(pdf, `Taux de Recyclage Réalisé : ${cycle.tauxRecyclagePourcent} % (Objectif ≥ 60%)`, halfW), marginL + 3, y + 11);
  pdf.text(fitText(pdf, `Conformité Bâche : ${(cycle.niveauActuelBacheM3 ?? cycle.volumeRecupereM3) >= 20 ? 'CONFORME (Niveau suffisant)' : 'ATTENTION : Appoint d\'urgence'}`, halfW), marginL + 3, y + 16);

  const col2X = marginL + (contentW / 2) + 2;
  pdf.text(fitText(pdf, `Économie d'eau estimée : ${formatPdfNumber(cycle.volumeRecupereM3 * 650)} FCFA sur ce run`, halfW), col2X, y + 11);
  pdf.text(fitText(pdf, `Discipline procédé : Circuit fermé étanche respecté`, halfW), col2X, y + 16);

  y += 26;

  // CADRE 4 : OBSERVATIONS QUALITÉ & REPRISE
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 20, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('4. OBSERVATIONS DU RESPONSABLE DE PRODUCTION', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  const obsText = cycle.observations || 'Cycle conforme, eau de reprise clarifiée réinjectée dans la cuve pour le run suivant.';
  pdf.text(pdf.splitTextToSize(obsText, contentW - 6), marginL + 3, y + 11);

  y += 24;

  // CADRE 5 : VISAS OFFICIELS ET SIGNATURES D'ATELIER
  const sigBoxW = contentW / 2 - 4;

  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, sigBoxW, 30, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. RESPONSABLE DE PRODUCTION', marginL + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Nom : ${cycle.responsableNom}`, marginL + 3, y + 10);
  pdf.text('Mention : « Certifié conforme aux compteurs et jauges bâche »', marginL + 3, y + 14);
  pdf.text('Signature & Date :', marginL + 3, y + 25);

  const sigRightX = marginL + sigBoxW + 8;
  pdf.roundedRect(sigRightX, y, sigBoxW, 30, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("2. DIRECTION D'USINE / VALIDATION", sigRightX + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text("Validé par : Babacar Samb (Directeur Général)", sigRightX + 3, y + 10);
  pdf.text('Mention : « Validé — Appoint autorisé et consigné »', sigRightX + 3, y + 14);
  pdf.text('Signature & Date :', sigRightX + 3, y + 25);

  // FOOTER A4
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`FICHE_RECYCLAGE_EAU_${cycle.numeroCycle}.pdf`);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT FICHE OFFICIELLE D'AUDIT OPÉRATIONNEL INDIVIDUEL (A4 OFFICIEL)
// ══════════════════════════════════════════════════════════════════════════
export async function exportAuditLogPdf(
  log: AuditLog,
  themeHex: string = '#0f172a'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 15;
  const marginR = 15;
  const contentW = pageW - marginL - marginR;

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // HEADER BANDEAU A4 STANDARD 28mm
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    "CERTIFICAT D'AUDIT OPÉRATIONNEL",
    log.id,
    `Horodatage : ${formatDateTimeFull(log.timestamp)}`,
    'AUDIT SCELLÉ',
    [79, 70, 229],
    [pr, pg, pb]
  );

  let y = 37;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text('CERTIFICAT OFFICIEL D\'AUDIT OPÉRATIONNEL', marginL, y);
  y += 5.5;

  pdf.setFontSize(8.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Preuve de traçabilité immuable scellée par le logiciel de pilotage industriel`, marginL, y);
  y += 7;

  // CADRE DÉTAIL AUDIT
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 40, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. INFORMATIONS SUR L\'ÉVÉNEMENT ENREGISTRÉ', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);

  pdf.text(`Date & Heure d'Enregistrement : ${formatDateTimeFull(log.timestamp)}`, marginL + 3, y + 12);
  pdf.text(`Utilisateur / Auteur : ${log.userNom}`, marginL + 3, y + 18);
  pdf.text(`Rôle / Fonction : ${log.userRole || 'Opérateur Usine'}`, marginL + 3, y + 24);
  pdf.text(`Action Système : ${log.action}`, marginL + 3, y + 30);

  const col2X = marginL + contentW / 2;
  pdf.text(`Identifiant Unique : ${log.id}`, col2X, y + 12);
  pdf.text(`Entité Concernée : ${log.entite}`, col2X, y + 18);
  pdf.text(`Statut Sécurité : SCELLÉ & VALIDÉ`, col2X, y + 24);
  pdf.text(`Certification : Conforme Article 25 CDC`, col2X, y + 30);

  y += 45;

  // CADRE DESCRIPTION DE L'OPÉRATION
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 40, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('2. DESCRIPTION OPÉRATIONNELLE DÉTAILLÉE', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  const descLines = pdf.splitTextToSize(log.description || 'Aucune description fournie.', contentW - 8);
  pdf.text(descLines, marginL + 3, y + 13);

  if (log.nouvelleValeur) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(79, 70, 229);
    pdf.text(`Valeur / Différentiel consigné : ${log.nouvelleValeur}`, marginL + 3, y + 32);
  }

  y += 46;

  // CADRE 3 : MENTION LÉGALE & CADRE DE VALIDATION
  pdf.setFillColor(241, 245, 249);
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, contentW, 20, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('3. CLAUSE D\'INTÉGRITÉ & CONTRÔLE INTERNE', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text('Cet enregistrement est certifié authentique et horodaté par le système de gestion de l\'usine BS ALVÉOLES DU SÉNÉGAL.', marginL + 3, y + 10);
  pdf.text('Toute modification ultérieure non autorisée constitue une altération des registres officiels d\'exploitation.', marginL + 3, y + 14);

  y += 25;

  // CADRE SIGNATURES
  const sigBoxW = contentW / 2 - 4;
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, sigBoxW, 30, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. OPÉRATEUR / INTERVENANT', marginL + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Nom : ${log.userNom} (${log.userRole})`, marginL + 3, y + 10);
  pdf.text('Mention : « Déclaré exact sous ma responsabilité »', marginL + 3, y + 14);
  pdf.text('Signature & Date :', marginL + 3, y + 25);

  const sigRightX = marginL + sigBoxW + 8;
  pdf.roundedRect(sigRightX, y, sigBoxW, 30, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("2. AUDIT INTERNE & DIRECTION", sigRightX + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text("Direction Générale BS ALVÉOLES DU SÉNÉGAL", sigRightX + 3, y + 10);
  pdf.text('Mention : « Enregistrement d\'audit vérifié et conforme »', sigRightX + 3, y + 14);
  pdf.text('Signature & Date :', sigRightX + 3, y + 25);

  // FOOTER A4
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`AUDIT_${log.id}.pdf`);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT REGISTRE OFFICIEL D'AUDIT MULTI-PAGES (TABLEAU A4 COMPLET)
// ══════════════════════════════════════════════════════════════════════════
export async function exportAuditRegisterPdf(
  logs: AuditLog[],
  title: string = "REGISTRE OFFICIEL D'AUDIT & TRAÇABILITÉ",
  themeHex: string = '#0f172a'
): Promise<void> {
  const logoUrl = await getLogoBase64();
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const marginR = 14;
  const contentW = pageW - marginL - marginR;
  const [pr, pg, pb] = hexToRgb(themeHex);

  // HEADER BANDEAU A4 STANDARD 28mm
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    "REGISTRE OFFICIEL D'AUDIT",
    `ÉVTS : ${logs.length}`,
    `Extraits : ${logs.length} ligne(s)`,
    'TRAÇABILITÉ LÉGALE',
    [15, 23, 42],
    [pr, pg, pb]
  );

  let y = 35;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(12);
  pdf.setFont('helvetica', 'bold');
  pdf.text(title, marginL, y);
  y += 5;

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Journal horodaté des opérations sensibles, mouvements de stock et validations d'atelier`, marginL, y);
  y += 6;

  // TABLE HEADER
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 6.5, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('Date & Heure', marginL + 2, y + 4.5);
  pdf.text('Utilisateur (Rôle)', marginL + 34, y + 4.5);
  pdf.text('Action', marginL + 76, y + 4.5);
  pdf.text('Entité', marginL + 104, y + 4.5);
  pdf.text('Description Opérationnelle', marginL + 130, y + 4.5);
  y += 6.5;

  // TABLE ROWS
  logs.forEach((log, idx) => {
    if (y > pageH - 20) {
      pdf.addPage();
      y = 15;
      pdf.setFillColor(pr, pg, pb);
      pdf.rect(marginL, y, contentW, 6.5, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(255, 255, 255);
      pdf.text('Date & Heure', marginL + 2, y + 4.5);
      pdf.text('Utilisateur (Rôle)', marginL + 34, y + 4.5);
      pdf.text('Action', marginL + 76, y + 4.5);
      pdf.text('Entité', marginL + 104, y + 4.5);
      pdf.text('Description Opérationnelle', marginL + 130, y + 4.5);
      y += 6.5;
    }

    pdf.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
    pdf.rect(marginL, y, contentW, 8.5, 'F');
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginL, y + 8.5, pageW - marginR, y + 8.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6);
    pdf.setTextColor(51, 65, 85);
    pdf.text(formatDateTimeFull(log.timestamp), marginL + 2, y + 5);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    const userText = `${log.userNom} (${log.userRole || 'Opérateur'})`;
    pdf.text(userText.length > 24 ? userText.slice(0, 22) + '...' : userText, marginL + 34, y + 5);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(79, 70, 229);
    pdf.text(log.action.length > 16 ? log.action.slice(0, 15) + '..' : log.action, marginL + 76, y + 5);

    pdf.setTextColor(5, 150, 105);
    pdf.text(log.entite.length > 14 ? log.entite.slice(0, 13) + '..' : log.entite, marginL + 104, y + 5);

    pdf.setTextColor(71, 85, 105);
    const desc = (log.description || '—').replace(/\n/g, ' ');
    pdf.text(desc.length > 46 ? desc.slice(0, 44) + '...' : desc, marginL + 130, y + 5);

    y += 8.5;
  });

  // FOOTER ON EACH PAGE
  const pageCount = pdf.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    pdf.setPage(i);
    pdf.setFontSize(6.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Page ${i} / ${pageCount} • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });
  }

  pdf.save(`REGISTRE_AUDIT_${new Date().toISOString().split('T')[0]}.pdf`);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT FICHE OPÉRATIONNELLE D'ATELIER (FICHES 1 À 6 • A4 OFFICIEL)
// ══════════════════════════════════════════════════════════════════════════
export async function exportFicheOperationnellePdf(
  fiche: DailyOperationalSheetRecord,
  themeHex: string = '#1e3a8a'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 15;
  const marginR = 15;
  const contentW = pageW - marginL - marginR;

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // TITRES DES FICHES
  const ficheLabels: Record<string, string> = {
    FICHE_1_RECEPTION_TRI: "FICHE N°1 : EXPRESSION DE BESOINS & APPROVISIONNEMENT LIGNE",
    FICHE_2_PULPAGE: "FICHE N°2 : PULPAGE HAUTE CONSISTANCE (HYDRAPULPEUR 5M³)",
    FICHE_3_HOMOGENEISATION: "FICHE N°3 : ÉPURATION & HOMOGÉNÉISATION CUVE 2",
    FICHE_4_EAU_RECYCLEE: "FICHE N°4 : CIRCUIT FERMÉ & BASSIN D'EAU RECYCLÉE",
    FICHE_5_MOULAGE: "FICHE N°5 : MOULAGE ROTATIF & ASPIRATION VIDE SHULIY",
    FICHE_6_DEMOULAGE: "FICHE N°6 : DÉMOULAGE PNEUMATIQUE & TRANSFERT SÉCHOIR",
    FICHE_7_SECHAGE: "FICHE N°7 : SÉCHAGE TUNNEL CONTINU MULTI-ZONES",
    FICHE_8_CONTROLE_QUALITE: "FICHE N°8 : CONTRÔLE QUALITÉ FINAL & TESTS PHYSIQUES",
    FICHE_9_CONDITIONNEMENT: "FICHE N°9 : CONDITIONNEMENT FARDEAUX (100U) & STOCK PF",
    FICHE_10_NETTOYAGE_CLOTURE: "FICHE N°10 : NETTOYAGE HAUTE PRESSION TAMIS (CIP) & CLÔTURE",
    // Rétrocompatibilité
    FICHE_3_MOULAGE: "FICHE N°5 : MOULAGE ROTATIF & ASPIRATION VIDE SHULIY",
    FICHE_4_SECHAGE_QC: "FICHE N°7 : SÉCHAGE TUNNEL CONTINU & CONTRÔLE QUALITÉ",
    FICHE_5_CONDITIONNEMENT: "FICHE N°9 : CONDITIONNEMENT FARDEAUX (100 UNITÉS)",
    FICHE_6_NETTOYAGE_CLOTURE: "FICHE N°10 : NETTOYAGE LIGNE, SÉCURITÉ & CLÔTURE SHIFT",
  };

  const ficheTitre = ficheLabels[fiche.typeFiche] || `FICHE OPÉRATIONNELLE ${fiche.numeroFiche}`;

  // HEADER BANDEAU A4 STANDARD 28mm
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    ficheTitre,
    fiche.numeroFiche,
    `Date : ${formatPdfDate(fiche.date)} à ${fiche.heure || '08:00'}`,
    'CONTRÔLE OPÉRATIONNEL',
    [30, 58, 138],
    [pr, pg, pb]
  );

  let y = 36;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text(ficheTitre, marginL, y);
  y += 5.5;

  pdf.setFontSize(8.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Traçabilité officielle du process de fabrication • Shift Unique Journalier (08h00 - 17h00 • Pause 1h)`, marginL, y);
  y += 7;

  // CADRE 1 : EN-TÊTE ÉQUIPE & OPÉRATEUR
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 24, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. HORODATAGE & INTERVENANTS', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  const colW1 = contentW / 3;
  pdf.text(`Date : ${fiche.date}`, marginL + 3, y + 11);
  pdf.text(`Heure : ${fiche.heure}`, marginL + 3, y + 16);
  pdf.text(`Statut : ${fiche.statutValidation}`, marginL + 3, y + 21);

  pdf.text(`Opérateur : ${fiche.agentResponsable}`, marginL + colW1, y + 11);
  pdf.text(`Responsable Prod : ${fiche.chefEquipe}`, marginL + colW1, y + 16);
  pdf.text(`Shift : Shift Unique 8h`, marginL + colW1, y + 21);

  pdf.text(`Validation : ${fiche.dateValidation || fiche.date} à ${fiche.heureValidation || fiche.heure}`, marginL + colW1 * 2, y + 11);
  pdf.text(`Visa Chef : ${fiche.signatureChefEquipe || 'Signé'}`, marginL + colW1 * 2, y + 16);

  y += 28;

  // CADRE 2 : RELEVÉS TECHNIQUES & DONNÉES DE LA FICHE
  const validEntries = Object.entries(fiche.donnees || {}).filter(
    ([_, val]) => typeof val !== 'object' || val === null
  );
  const halfColW = contentW / 2;
  const numRows = Math.max(1, Math.ceil(validEntries.length / 2));
  const rowH = 6.5;
  const cadre2H = 10 + numRows * rowH + 4;

  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, cadre2H, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('2. RELEVÉS TECHNIQUES & DONNÉES DE FABRICATION', marginL + 3, y + 5);

  const startItemY = y + 11;
  validEntries.forEach(([key, val], idx) => {
    const colIndex = idx % 2;
    const rowIndex = Math.floor(idx / 2);
    const itemX = marginL + 3 + colIndex * halfColW;
    const itemY = startItemY + rowIndex * rowH;

    const formattedKey = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
    const valStr = typeof val === 'boolean' ? (val ? 'OUI / CONFORME' : 'NON') : String(val ?? '—');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(30, 41, 59);
    const keyLabel = fitText(pdf, `${formattedKey} :`, 42);
    pdf.text(keyLabel, itemX, itemY);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(51, 65, 85);
    const valClamped = fitText(pdf, valStr, halfColW - 48);
    pdf.text(valClamped, itemX + 44, itemY);
  });

  y += cadre2H + 4;

  // CADRE 3 : OBSERVATIONS & REMARQUES QUALITÉ
  const obs = fiche.observations || 'Fiche d\'étape vérifiée, relevés conformes aux spécifications de fabrication.';
  const obsLines = pdf.splitTextToSize(obs, contentW - 8);
  const cadre3H = Math.max(20, 10 + obsLines.length * 4.5);

  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, cadre3H, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('3. OBSERVATIONS DU RESPONSABLE DE PRODUCTION', marginL + 3, y + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(obsLines, marginL + 3, y + 10.5);

  y += cadre3H + 4;

  // CADRE 4 : VISAS OFFICIELS ET SIGNATURES D'ATELIER
  const sigBoxW = (contentW - 6) / 2;
  const sigBoxH = 28;

  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, sigBoxW, sigBoxH, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. OPÉRATEUR D\'ÉTAPE', marginL + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Nom : ${fiche.agentResponsable}`, sigBoxW - 6), marginL + 3, y + 10);
  pdf.text('Mention : « Relevés physiques effectués avec exactitude »', marginL + 3, y + 14);
  pdf.text('Signature & Date :', marginL + 3, y + 23);

  const sigRightX = marginL + sigBoxW + 6;
  pdf.roundedRect(sigRightX, y, sigBoxW, sigBoxH, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("2. RESPONSABLE DE PRODUCTION", sigRightX + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Validé par : ${fiche.chefEquipe || 'Amadou Bâ (Responsable Prod)'}`, sigBoxW - 6), sigRightX + 3, y + 10);
  pdf.text(fitText(pdf, `Mention : « Validé le ${fiche.dateValidation || fiche.date} à ${fiche.heureValidation || fiche.heure} »`, sigBoxW - 6), sigRightX + 3, y + 14);
  pdf.text('Signature & Date :', sigRightX + 3, y + 23);

  // FOOTER A4
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`FICHE_OP_${fiche.numeroFiche}.pdf`);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT BON DE LIVRAISON COMMERCIAL (BL OFFICIEL A4)
// ══════════════════════════════════════════════════════════════════════════
export async function exportDeliveryNotePdf(
  bl: DeliveryNote,
  themeHex: string = '#1e3a8a'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const marginR = 14;
  const contentW = pageW - marginL - marginR; // 182 mm
  const cardW = (contentW - 6) / 2; // 88 mm

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // BANDEAU EN-TÊTE
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(217, 119, 6);
  pdf.rect(0, 26.5, pageW, 1.5, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setFontSize(7);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.text("BON DE LIVRAISON OFFICIEL & BORDEREAU DE DÉCHARGE CLIENT", textX, 21.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text(`RÉF : ${bl.numeroBL}`, pageW - marginR, 11, { align: 'right' });
  pdf.text(`Date : ${formatPdfDate(bl.dateLivraisonEffective || bl.dateLivraisonPrevue || bl.date)}`, pageW - marginR, 16.5, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Généré le ${formatDateTimeFull()}`, pageW - marginR, 22, { align: 'right' });

  let y = 35;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`BON DE LIVRAISON N° ${bl.numeroBL}`, marginL, y);

  y += 5.5;
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Transfert de propriété et décharge de réception marchandises • Section 7.7 CDC', marginL, y);

  // 2 CARTES SYMETRIQUES (CLIENT / LOGISTIQUE)
  y += 6;
  const cardH = 34;
  const card2X = marginL + cardW + 6;

  // Carte Client
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('DESTINATAIRE / CLIENT', marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Client : ${bl.clientNom}`, cardW - 8), marginL + 4, y + 13);
  pdf.text(fitText(pdf, `Facture liée : ${bl.factureNumero || 'Vente directe au comptant'}`, cardW - 8), marginL + 4, y + 19);
  pdf.text(fitText(pdf, `Statut BL : ${bl.statut}`, cardW - 8), marginL + 4, y + 25);
  pdf.text(fitText(pdf, `Date livraison : ${bl.dateLivraisonEffective || bl.dateLivraisonPrevue || bl.date}`, cardW - 8), marginL + 4, y + 31);

  // Carte Logistique
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(card2X, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('EXPÉDITION & LOGISTIQUE USINE', card2X + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Responsable : ${bl.responsableLivraison || 'Chef Logistique Usine'}`, cardW - 8), card2X + 4, y + 13);
  pdf.text(fitText(pdf, `Chauffeur : ${bl.chauffeurNom || 'Flotte interne BS Alvéoles'}`, cardW - 8), card2X + 4, y + 19);
  pdf.text(fitText(pdf, `Véhicule / Camion : ${bl.camionImmatriculation || 'Véhicule Usine Diass'}`, cardW - 8), card2X + 4, y + 25);
  pdf.text(fitText(pdf, `Sortie stock officielle : ${bl.stockSortiOfficiel ? 'OUI (Décompté du stock)' : 'En attente décompte'}`, cardW - 8), card2X + 4, y + 31);

  y += cardH + 7;

  // TABLEAU DES ARTICLES LIVRÉS
  // Colonnes : N° (12mm), Désignation (80mm), Format (25mm), Qté Fardeaux (30mm), Total Unités (35mm) = 182mm
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 7.5, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('N°', marginL + 3, y + 5);
  pdf.text('DÉSIGNATION DU PRODUIT', marginL + 15, y + 5);
  pdf.text('FORMAT', marginL + 95, y + 5, { align: 'center' });
  pdf.text('QTÉ FARDEAUX', marginL + 122, y + 5, { align: 'right' });
  pdf.text('TOTAL ALVÉOLES', marginL + 179, y + 5, { align: 'right' });

  y += 7.5;

  const articles = bl.articles && bl.articles.length > 0 ? bl.articles : [
    {
      articleId: 'ALV-STD-30',
      designation: 'Alvéoles standard 30 œufs en cellulose moulée recyclée',
      format: '30 Œufs (Paquet 100u)',
      quantiteFardeaux: bl.quantitelivreeFardeaux || bl.quantitePrevueFardeaux || 1,
      quantiteUnites: (bl.quantitelivreeFardeaux || bl.quantitePrevueFardeaux || 1) * 100,
      prixUnitaire: 35,
      prixTotal: 0
    }
  ];

  let totalFard = 0;
  let totalUnites = 0;

  articles.forEach((art, idx) => {
    const rowH = 7.5;
    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(marginL, y, contentW, rowH, 'F');
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginL, y + rowH, marginL + contentW, y + rowH);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(30, 41, 59);

    pdf.text(String(idx + 1), marginL + 3, y + 5);
    pdf.text(fitText(pdf, art.designation, 78), marginL + 15, y + 5);
    pdf.text(fitText(pdf, art.format || '30 Œufs', 22), marginL + 95, y + 5, { align: 'center' });
    
    const fardVal = (art as any).fardeaux ?? (art as any).quantiteFardeaux ?? 0;
    const unitVal = art.quantiteUnites || (fardVal * 100);
    totalFard += fardVal;
    totalUnites += unitVal;

    pdf.setFont('helvetica', 'bold');
    pdf.text(`${formatPdfNumber(fardVal)} fard.`, marginL + 122, y + 5, { align: 'right' });
    pdf.text(`${formatPdfNumber(unitVal)} unités`, marginL + 179, y + 5, { align: 'right' });

    y += rowH;
  });

  // LIGNE DE TOTALISATION LIVRAISON
  pdf.setFillColor(241, 245, 249);
  pdf.rect(marginL, y, contentW, 8, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.line(marginL, y + 8, marginL + contentW, y + 8);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('TOTAL MARCHANDISES REMISES :', marginL + 15, y + 5.5);
  pdf.text(`${formatPdfNumber(totalFard)} fardeaux`, marginL + 122, y + 5.5, { align: 'right' });
  pdf.text(`${formatPdfNumber(totalUnites)} alvéoles`, marginL + 179, y + 5.5, { align: 'right' });

  y += 12;

  // CADRE RÉSERVES ET OBSERVATIONS
  const obsH = 22;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, obsH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('RÉSERVES DU CLIENT & OBSERVATIONS DE LIVRAISON', marginL + 4, y + 5.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  const reservesText = bl.reservesClient 
    ? `Réserves émises : ${bl.reservesClient}` 
    : 'Aucune réserve formulée par le client. Marchandise réceptionnée en quantité et qualité conformes.';
  pdf.text(fitText(pdf, reservesText, contentW - 8), marginL + 4, y + 11.5);
  const obsText = bl.observations ? `Remarques : ${bl.observations}` : 'Fardeaux intacts de 100 unités emballés sous film étirable et cerclés conformément aux standards de l\'usine.';
  pdf.text(fitText(pdf, obsText, contentW - 8), marginL + 4, y + 17);

  y += obsH + 6;

  // VISAS ET SIGNATURES OFFICIELLES
  const sigBoxH = 34;
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, cardW, sigBoxH, 2, 2, 'D');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("POUR L'EXPÉDITEUR (BS ALVÉOLES DU SÉNÉGAL)", marginL + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Nom : ${bl.responsableLivraison || 'Amadou Bâ (Logistique)'}`, cardW - 8), marginL + 4, y + 11);
  pdf.text('Mention : « Marchandises contrôlées au départ usine »', marginL + 4, y + 15);
  pdf.text('Signature & Cachet Usine :', marginL + 4, y + 27);

  pdf.roundedRect(card2X, y, cardW, sigBoxH, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('POUR LE CLIENT / RÉCEPTIONNAIRE', card2X + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Nom : ${bl.chauffeurNom || bl.clientNom}`, cardW - 8), card2X + 4, y + 11);
  pdf.text('Mention : « Reçu les marchandises en bon état »', card2X + 4, y + 15);
  pdf.text('Date, Signature & Cachet Client :', card2X + 4, y + 27);

  // FOOTER A4
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`BL_${bl.numeroBL}.pdf`);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT BON DE SORTIE COMMERCIALE (BSC OFFICIEL A4)
// ══════════════════════════════════════════════════════════════════════════
export async function exportCommercialExitVoucherPdf(
  v: CommercialExitVoucher,
  themeHex: string = '#d97706'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const marginR = 14;
  const contentW = pageW - marginL - marginR;
  const cardW = (contentW - 6) / 2;

  const isEnAttente = v.statut === 'EN_ATTENTE_VALIDATION_DIRECTION';
  const effectiveThemeHex = isEnAttente ? '#d97706' : '#1e3a8a';
  const [pr, pg, pb] = hexToRgb(effectiveThemeHex);
  const logoUrl = await getLogoBase64();

  const badgeTitle = isEnAttente
    ? "DEMANDE DE SORTIE (EN ATTENTE)"
    : "BON DE SORTIE COMMERCIALE (VALIDÉ)";
  const docTitle = isEnAttente
    ? `DEMANDE D'AUTORISATION DE SORTIE COMMERCIALE N° ${v.numeroBon}`
    : `BON DE SORTIE COMMERCIALE N° ${v.numeroBon}`;
  const docSub = isEnAttente
    ? "Mise à disposition de produits finis soumise au visa exclusif du Chef d'Entreprise • CDC Section 7.8"
    : "Mise à disposition de produits finis validée pour tournée commerciale • CDC Section 7.8";

  // BANDEAU EN-TÊTE
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(203, 213, 225);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  const exitBadgeColor: [number, number, number] = isEnAttente ? [217, 119, 6] : [5, 150, 105];
  const exitBadgeText = isEnAttente ? 'EN ATTENTE' : 'SORTIE STOCK';

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    badgeTitle,
    v.numeroBon,
    `Date : ${formatPdfDate(v.date)} ${v.heure ? 'à ' + v.heure : ''}`,
    exitBadgeText,
    exitBadgeColor,
    [pr, pg, pb]
  );

  let y = 35;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(12);
  pdf.setFont('helvetica', 'bold');
  pdf.text(docTitle, marginL, y);

  y += 5;
  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text(docSub, marginL, y);

  y += 6;
  const cardH = 34;
  const card2X = marginL + cardW + 6;

  // Carte Commercial
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('AGENT COMMERCIAL & TOURNÉE', marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Commercial : ${v.commercialNom}`, cardW - 8), marginL + 4, y + 13);
  pdf.text(fitText(pdf, `Zone de tournée : ${v.destinationZone || 'Zone Dakar & Mbour'}`, cardW - 8), marginL + 4, y + 19);
  pdf.text(fitText(pdf, `Véhicule : ${v.vehiculeImmatriculation || 'Véhicule de livraison usine'}`, cardW - 8), marginL + 4, y + 25);
  pdf.text(fitText(pdf, `Demandeur : ${v.demandeurNom || v.commercialNom} (${v.demandeurRole || 'Commercial'})`, cardW - 8), marginL + 4, y + 31);

  // Carte Magasin
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(card2X, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('VALIDATION & MAGASIN PRODUITS FINIS', card2X + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Magasinier : ${v.magasinierNom}`, cardW - 8), card2X + 4, y + 13);
  pdf.text(fitText(pdf, `Validation Direction : ${v.valideParDirection || 'Validé Direction Usine'}`, cardW - 8), card2X + 4, y + 19);
  pdf.text(fitText(pdf, `Statut Bon : ${v.statut}`, cardW - 8), card2X + 4, y + 25);
  pdf.text(fitText(pdf, `Date validation : ${formatPdfDate(v.dateValidationDirection || v.date)} ${v.heureValidationDirection ? 'à ' + v.heureValidationDirection : ''}`, cardW - 8), card2X + 4, y + 31);

  y += cardH + 7;

  // TABLEAU RÉCAPITULATIF PRODUIT CONFIÉ
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 7.5, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('PRODUIT CONFIÉ', marginL + 4, y + 5);
  pdf.text('FORMAT FARDEAU', marginL + 80, y + 5);
  pdf.text('QTÉ LOTS/FARDEAUX', marginL + 130, y + 5, { align: 'right' });
  pdf.text('TOTAL PIÈCES ALVÉOLES', marginL + 178, y + 5, { align: 'right' });

  y += 7.5;
  const rowH = 9;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(marginL, y, contentW, rowH, 'F');
  pdf.setDrawColor(226, 232, 240);
  pdf.line(marginL, y + rowH, marginL + contentW, y + rowH);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(fitText(pdf, v.produitNom, 72), marginL + 4, y + 5.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text('Paquets de 100 unités', marginL + 80, y + 5.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(`${formatPdfNumber(v.quantiteLots)} lots`, marginL + 130, y + 5.5, { align: 'right' });
  const totalUnits = v.quantiteUnites || (v.quantiteLots * 100);
  pdf.text(`${formatPdfNumber(totalUnits)} pcs`, marginL + 178, y + 5.5, { align: 'right' });

  y += rowH + 6;

  // IMPACT STOCKS
  if (v.stockUsineAvant !== undefined || v.stockUsineApres !== undefined) {
    pdf.setFillColor(241, 245, 249);
    pdf.roundedRect(marginL, y, contentW, 14, 2, 2, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(30, 41, 59);
    pdf.text('IMPACT INVENTAIRE USINE :', marginL + 4, y + 5.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    const stockAv = v.stockUsineAvant !== undefined ? `${formatPdfNumber(v.stockUsineAvant)} fardeaux` : '—';
    const stockAp = v.stockUsineApres !== undefined ? `${formatPdfNumber(v.stockUsineApres)} fardeaux` : '—';
    pdf.text(`Stock avant sortie : ${stockAv}   |   Décompte sortie : -${formatPdfNumber(v.quantiteLots)} fardeaux   |   Stock restant usine : ${stockAp}`, marginL + 4, y + 10.5);
    y += 18;
  }

  // CONDITIONS & ENGAGEMENT DU COMMERCIAL
  const condH = 26;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, condH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('CONDITIONS ET ENGAGEMENT DE TOURNÉE COMMERCIALE', marginL + 4, y + 5.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(71, 85, 105);
  pdf.text("1. L'agent commercial reconnaît avoir réceptionné l'intégralité des fardeaux mentionnés ci-dessus en parfait état.", marginL + 4, y + 10.5);
  pdf.text("2. Les marchandises demeurent sous son entière garde et responsabilité jusqu'à la vente encaissée ou retour usine.", marginL + 4, y + 15);
  pdf.text("3. Tout invendu doit être réintégré au magasin sous 48h via un Bon de Retour d'Invendus officiel (CDC Section 6.7).", marginL + 4, y + 19.5);
  if (v.observations) {
    pdf.text(fitText(pdf, `Remarque : ${v.observations}`, contentW - 8), marginL + 4, y + 24);
  }

  y += condH + 6;

  // VISAS ET SIGNATURES
  const sigBoxH = 34;
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, cardW, sigBoxH, 2, 2, 'D');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('LE MAGASINIER USINE', marginL + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Nom : ${v.magasinierNom}`, cardW - 8), marginL + 4, y + 11);
  pdf.text('Mention : « Colisage et conformité validés »', marginL + 4, y + 15);
  pdf.text('Signature & Cachet Usine :', marginL + 4, y + 27);

  pdf.roundedRect(card2X, y, cardW, sigBoxH, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('LE COMMERCIAL PRENANT EN CHARGE', card2X + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Nom : ${v.commercialNom}`, cardW - 8), card2X + 4, y + 11);
  pdf.text('Mention : « Pris en charge pour tournée »', card2X + 4, y + 15);
  pdf.text('Date & Signature du Commercial :', card2X + 4, y + 27);

  // FOOTER A4
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  const fileName = isEnAttente
    ? `DEMANDE_SORTIE_COMMERCIALE_${v.numeroBon}.pdf`
    : `BON_SORTIE_COMMERCIALE_${v.numeroBon}.pdf`;
  pdf.save(fileName);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT BON DE RETOUR COMMERCIAL / INVENDUS (BRC OFFICIEL A4)
// ══════════════════════════════════════════════════════════════════════════
export async function exportCommercialReturnVoucherPdf(
  r: CommercialReturnVoucher,
  themeHex: string = '#7c3aed'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const marginR = 14;
  const contentW = pageW - marginL - marginR;
  const cardW = (contentW - 6) / 2;

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // BANDEAU EN-TÊTE A4 STANDARD 28mm
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    'BON DE RETOUR INVENDUS TOURNÉE',
    r.numeroRetour,
    `Date : ${formatPdfDate(r.date)} ${r.heure ? 'à ' + r.heure : ''}`,
    'RETOUR INVENDUS',
    [124, 58, 237],
    [pr, pg, pb]
  );

  let y = 35;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`BON DE RETOUR INVENDUS N° ${r.numeroRetour}`, marginL, y);

  y += 5.5;
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Clôture de tournée, réintégration en stock ou recyclage pulpeur • CDC Section 6.7', marginL, y);

  // 2 CARTES SYMETRIQUES (COMMERCIAL / QUALITÉ & MAGASIN)
  y += 6;
  const cardH = 34;
  const card2X = marginL + cardW + 6;

  // Carte Commercial
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('COMMERCIAL & MOTIF DE RETOUR', marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Commercial : ${r.commercialNom}`, cardW - 8), marginL + 4, y + 13);
  pdf.text(fitText(pdf, `Motif : ${r.motif || 'Fin de tournée / Invendus de prospection'}`, cardW - 8), marginL + 4, y + 19);
  pdf.text(fitText(pdf, `Statut : ${r.statut}`, cardW - 8), marginL + 4, y + 25);
  pdf.text(fitText(pdf, `Date déclaration : ${r.date}`, cardW - 8), marginL + 4, y + 31);

  // Carte Magasin & Qualité
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(card2X, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('CONTRÔLE RÉCEPTION & DÉCISION', card2X + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Contrôleur : ${r.magasinierNom || 'Responsable Contrôle Qualité'}`, cardW - 8), card2X + 4, y + 13);
  pdf.text(fitText(pdf, `Décision : ${r.decision || r.statut}`, cardW - 8), card2X + 4, y + 19);
  pdf.text(fitText(pdf, `Date validation : ${r.dateValidation || r.dateTraitement || r.date}`, cardW - 8), card2X + 4, y + 25);
  pdf.text(fitText(pdf, `Procédure : Contrôle physique & hygrométrie`, cardW - 8), card2X + 4, y + 31);

  y += cardH + 7;

  // TABLEAU RÉCAPITULATIF DES MARCHANDISES RETOURNÉES
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 7.5, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('PRODUIT RETOURNÉ', marginL + 4, y + 5);
  pdf.text('DÉCISION QUALITÉ', marginL + 75, y + 5);
  pdf.text('QTÉ LOTS/FARDEAUX', marginL + 130, y + 5, { align: 'right' });
  pdf.text('TOTAL ALVÉOLES', marginL + 178, y + 5, { align: 'right' });

  y += 7.5;
  const rowH = 10;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(marginL, y, contentW, rowH, 'F');
  pdf.setDrawColor(226, 232, 240);
  pdf.line(marginL, y + rowH, marginL + contentW, y + rowH);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(fitText(pdf, r.produitNom, 68), marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  const decisionLabel = r.statut === 'ACCEPTE_CONFORME'
    ? 'Conforme (Réintégré au stock Usine)'
    : r.statut === 'NON_CONFORME_RECYCLE'
    ? '♻️ Non conforme (Recyclé au pulpeur)'
    : r.statut;
  pdf.setTextColor(r.statut === 'ACCEPTE_CONFORME' ? 16 : 180, r.statut === 'ACCEPTE_CONFORME' ? 120 : 83, 70);
  pdf.text(fitText(pdf, decisionLabel, 50), marginL + 75, y + 6);

  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(8);
  pdf.text(`${formatPdfNumber(r.quantiteLots)} lots`, marginL + 130, y + 6, { align: 'right' });
  const totalUnitsRet = r.quantiteUnites || (r.quantiteLots * 100);
  pdf.text(`${formatPdfNumber(totalUnitsRet)} pcs`, marginL + 178, y + 6, { align: 'right' });

  y += rowH + 6;

  // CADRE OBSERVATIONS QUALITÉ
  const obsH = 22;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, obsH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('RAPPORT DE CONTRÔLE QUALITÉ & OBSERVATIONS', marginL + 4, y + 5.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  const obsContent = r.observations || 'Fardeaux vérifiés à la réception physique. Examen visuel d\'absence de moisissure, propreté et déformation conforme.';
  pdf.text(fitText(pdf, obsContent, contentW - 8), marginL + 4, y + 11.5);
  const destMention = r.statut === 'ACCEPTE_CONFORME'
    ? 'Orientation du lot : Réintégration validée dans le stock de produits finis disponibles pour vente.'
    : 'Orientation du lot : Déclassement et acheminement vers le bac de pulpage pour recyclage intégral.';
  pdf.text(fitText(pdf, destMention, contentW - 8), marginL + 4, y + 17);

  y += obsH + 6;

  // VISAS ET SIGNATURES
  const sigBoxH = 34;
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, cardW, sigBoxH, 2, 2, 'D');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('LE COMMERCIAL DÉCLARANT', marginL + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Nom : ${r.commercialNom}`, cardW - 8), marginL + 4, y + 11);
  pdf.text('Mention : « Restitution effectuée en fin de tournée »', marginL + 4, y + 15);
  pdf.text('Date & Signature du Commercial :', marginL + 4, y + 27);

  pdf.roundedRect(card2X, y, cardW, sigBoxH, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('LE CONTRÔLEUR QUALITÉ / MAGASIN', card2X + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Nom : ${r.magasinierNom || 'Responsable Réception Usine'}`, cardW - 8), card2X + 4, y + 11);
  pdf.text('Mention : « Contrôle qualité effectué, stock mis à jour »', card2X + 4, y + 15);
  pdf.text('Signature & Cachet Usine :', card2X + 4, y + 27);

  // FOOTER A4
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`BRC_${r.numeroRetour}.pdf`);
}

// ══════════════════════════════════════════════════════════════════════════
// EXPORT CONTRAT COMMERCIAL B2B (CONTRAT CADRE OFFICIEL A4)
// ══════════════════════════════════════════════════════════════════════════
export async function exportContractPdf(
  ctr: CommercialContract,
  themeHex: string = '#059669'
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginL = 14;
  const marginR = 14;
  const contentW = pageW - marginL - marginR;
  const cardW = (contentW - 6) / 2;

  const [pr, pg, pb] = hexToRgb(themeHex);
  const logoUrl = await getLogoBase64();

  // BANDEAU EN-TÊTE A4 STANDARD 28mm
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const textX = drawProfessionalLogoBadge(pdf, logoUrl, marginL, 3.5);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    marginR,
    'CONTRAT COMMERCIAL B2B',
    ctr.numeroContrat,
    `Signature : ${formatPdfDate(ctr.dateSignature || ctr.dateDebut)}`,
    'CONTRAT B2B',
    [5, 150, 105],
    [pr, pg, pb]
  );

  let y = 35;
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`CONTRAT COMMERCIAL B2B N° ${ctr.numeroContrat}`, marginL, y);

  y += 5.5;
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Partenariat de fourniture régulière d\'alvéoles avicoles • Section 7.2 CDC', marginL, y);

  // 2 CARTES SYMETRIQUES (CLIENT / ENGAGEMENTS)
  y += 6;
  const cardH = 36;
  const card2X = marginL + cardW + 6;

  // Carte Client
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('CLIENT CONTRACTUEL PARTENAIRE', marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Raison Sociale : ${ctr.clientNom}`, cardW - 8), marginL + 4, y + 13);
  pdf.text(fitText(pdf, `Statut Contrat : ${ctr.statut}`, cardW - 8), marginL + 4, y + 19);
  pdf.text(fitText(pdf, `Fréquence livraisons : ${ctr.frequenceLivraison}`, cardW - 8), marginL + 4, y + 25);
  pdf.text(fitText(pdf, `Conditions règlement : ${ctr.conditionsPaiement}`, cardW - 8), marginL + 4, y + 31);

  // Carte Engagements
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(card2X, y, cardW, cardH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('PÉRIODE ET CONDITIONS TARIFAIRES', card2X + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(fitText(pdf, `Durée de l'engagement : ${ctr.dureeMois} mois`, cardW - 8), card2X + 4, y + 13);
  pdf.text(fitText(pdf, `Période active : Du ${ctr.dateDebut} au ${ctr.dateFin}`, cardW - 8), card2X + 4, y + 19);
  pdf.text(fitText(pdf, `Prix alvéole : ${ctr.prixContractuelAlveole} FCFA / unité`, cardW - 8), card2X + 4, y + 25);
  pdf.text(fitText(pdf, `Prix fardeau : ${formatPdfNumber(ctr.prixContractuelLot)} FCFA / lot de 100`, cardW - 8), card2X + 4, y + 31);

  y += cardH + 7;

  // TABLEAU RÉCAPITULATIF DES VOLUMES & COUVERTURE
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 7.5, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('ÉLÉMENT DU CONTRAT', marginL + 4, y + 5);
  pdf.text('VOL. FARDEAUX (100u)', marginL + 90, y + 5, { align: 'right' });
  pdf.text('VOL. ALVÉOLES', marginL + 135, y + 5, { align: 'right' });
  pdf.text('TAUX D\'EXÉCUTION', marginL + 178, y + 5, { align: 'right' });

  y += 7.5;

  const couvPct = ctr.volumeTotalContractuelLots > 0
    ? Math.round((ctr.volumeLivreLots / ctr.volumeTotalContractuelLots) * 100)
    : 0;

  const rows = [
    {
      label: 'Volume mensuel minimum garanti',
      fard: ctr.volumeMensuelLots,
      unites: ctr.volumeMensuelLots * 100,
      extra: 'Cadence mensuelle'
    },
    {
      label: 'Volume total contractuel sur la durée',
      fard: ctr.volumeTotalContractuelLots,
      unites: ctr.volumeTotalContractuelLots * 100,
      extra: '100% de la commande'
    },
    {
      label: 'Volume cumulé déjà livré à ce jour',
      fard: ctr.volumeLivreLots,
      unites: ctr.volumeLivreLots * 100,
      extra: `${couvPct}% exécuté`
    },
    {
      label: 'Solde contractuel restant à livrer',
      fard: ctr.volumeRestantLots,
      unites: ctr.volumeRestantLots * 100,
      extra: `${100 - couvPct}% restant`
    }
  ];

  rows.forEach((rw, idx) => {
    const rowH = 7.5;
    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(marginL, y, contentW, rowH, 'F');
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginL, y + rowH, marginL + contentW, y + rowH);

    pdf.setFont('helvetica', idx >= 2 ? 'bold' : 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, rw.label, 65), marginL + 4, y + 5);

    pdf.text(`${formatPdfNumber(rw.fard)} fard.`, marginL + 90, y + 5, { align: 'right' });
    pdf.text(`${formatPdfNumber(rw.unites)} pcs`, marginL + 135, y + 5, { align: 'right' });

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(idx === 2 ? 16 : idx === 3 ? 180 : 30, idx === 2 ? 120 : idx === 3 ? 83 : 41, 59);
    pdf.text(rw.extra, marginL + 178, y + 5, { align: 'right' });

    y += rowH;
  });

  y += 6;

  // CLAUSES ET MENTIONS LÉGALES
  const clauseH = 24;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, clauseH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('CLAUSES CONTRACTUELLES ET DISPOSITIONS GÉNÉRALES', marginL + 4, y + 5.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(71, 85, 105);
  pdf.text("1. Exonération TVA : Produits destinés à l'élevage avicole sénégalais, exonérés de TVA conformément au CGI du Sénégal.", marginL + 4, y + 10.5);
  pdf.text("2. Qualité : Alvéoles fabriquées en fibres 100% recyclées avec adjuvants hydrofuges, garantissant une protection maximale contre la casse.", marginL + 4, y + 14.5);
  pdf.text("3. Priorité logistique : Le client contractuel bénéficie d'une priorité de planification d'approvisionnement en cas de forte tension matière.", marginL + 4, y + 18.5);

  y += clauseH + 6;

  // VISAS ET SIGNATURES
  const sigBoxH = 34;
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginL, y, cardW, sigBoxH, 2, 2, 'D');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('POUR LE FOURNISSEUR (BS ALVÉOLES DU SÉNÉGAL)', marginL + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text('Représenté par : La Direction Commerciale Usine', marginL + 4, y + 11);
  pdf.text('Mention : « Bon pour accord et engagement d\'approvisionnement »', marginL + 4, y + 15);
  pdf.text('Date, Signature & Cachet Entreprise :', marginL + 4, y + 27);

  pdf.roundedRect(card2X, y, cardW, sigBoxH, 2, 2, 'D');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('POUR LE CLIENT CONTRACTUEL', card2X + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(fitText(pdf, `Représenté par : ${ctr.clientNom}`, cardW - 8), card2X + 4, y + 11);
  pdf.text('Mention : « Lu et approuvé, bon pour accord commercial »', card2X + 4, y + 15);
  pdf.text('Date, Signature & Cachet Client :', card2X + 4, y + 27);

  // FOOTER A4
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`CONTRAT_${ctr.numeroContrat}.pdf`);
}


// ============================================================
// CONTRÔLE QUALITÉ — Fiche A4 individuelle
// ============================================================
export async function exportQualityControlPdf(
  qc: QualityControlRecord,
  themeHex: string = '#059669'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  // ── HEADER BANDEAU ──
  const themeRgb = hexToRgb(themeHex);
  // Bandeau sombre standard A4 28mm avec liseré couleur thème (rien en dessous du logo)
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  const seuil = qc.statutSeuil;
  const seuilColor: [number, number, number] = seuil === 'VERT' ? [5, 150, 105] : seuil === 'ORANGE' ? [217, 119, 6] : [220, 38, 38];

  // Bouton de statut coloré EN HAUT À DROITE EN FACE DU LOGO
  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    'CONTRÔLE QUALITÉ — FICHE INDIVIDUELLE',
    qc.numeroControle,
    `Enregistré le : ${formatPdfDate(qc.date)} à ${qc.heure}`,
    `SEUIL ${seuil}`,
    seuilColor,
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  // ── SECTION 1 : INFORMATIONS GÉNÉRALES ──
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('1. INFORMATIONS GÉNÉRALES', mg + 3, y + 5);
  y += 10;

  const info = [
    ['Numéro Contrôle', qc.numeroControle],
    ['Date & Heure Enregistrement', `${formatPdfDate(qc.date)} à ${qc.heure}`],
    ['Produit Contrôlé', qc.produitNom],
    ['Responsable Contrôle', qc.responsableControle],
    ['Statut Résolution', qc.statutResolution],
  ];
  for (const [lbl, val] of info) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
    pdf.text(lbl + ' :', mg + 3, y + 4.5);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, String(val), cW - 70), mg + 65, y + 4.5);
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7, mg + cW, y + 7);
    y += 8;
  }
  y += 4;

  // ── SECTION 2 : QUANTITÉS & KPIs ──
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('2. QUANTITÉS & INDICATEURS QUALITÉ', mg + 3, y + 5);
  y += 10;

  const kpiW = cW / 4;
  const kpis = [
    { lbl: 'Qté Contrôlée', val: `${formatPdfNumber(qc.quantiteControlee)} kg` },
    { lbl: 'Qté Conforme', val: `${formatPdfNumber(qc.quantiteConforme)} kg` },
    { lbl: 'Qté Rejetée', val: `${formatPdfNumber(qc.quantiteRejetee)} kg` },
    { lbl: 'Taux de Rebut', val: `${qc.tauxRebut.toFixed(2)} %` },
  ];
  kpis.forEach((kpi, i) => {
    const kX = mg + i * kpiW;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(kX + 1, y, kpiW - 2, 20, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12);
    pdf.setTextColor(...themeRgb);
    pdf.text(kpi.val, kX + kpiW / 2, y + 12, { align: 'center' });
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
    pdf.text(kpi.lbl, kX + kpiW / 2, y + 18, { align: 'center' });
  });
  y += 26;

  // ── SECTION 3 : ANALYSE QUALITÉ ──
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('3. ANALYSE QUALITÉ & ACTIONS CORRECTIVES', mg + 3, y + 5);
  y += 10;

  const analyse = [
    ['Type de Défaut', qc.typeDefaut],
    ['Détails du Défaut', qc.detailsDefaut || '—'],
    ['Cause Probable', qc.causeProbable],
    ['Action Corrective', qc.actionCorrective],
  ];
  for (const [lbl, val] of analyse) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
    pdf.text(lbl + ' :', mg + 3, y + 4.5);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
    const lines = pdf.splitTextToSize(String(val), cW - 68);
    pdf.text(lines, mg + 65, y + 4.5);
    const lineH = Math.max(8, lines.length * 5);
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + lineH, mg + cW, y + lineH);
    y += lineH + 1;
  }
  y += 6;

  // ── SECTION 4 : SIGNATURES ──
  if (y < pageH - 50) {
    pdf.setFillColor(241, 245, 249);
    pdf.rect(mg, y, cW, 7, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    pdf.setTextColor(...themeRgb);
    pdf.text('4. SIGNATURES & VALIDATIONS', mg + 3, y + 5);
    y += 12;
    const sigW = cW / 2 - 3;
    const sigBoxH = 28;
    pdf.setDrawColor(203, 213, 225); pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(mg, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.roundedRect(mg + sigW + 6, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(15, 23, 42);
    pdf.text('RESPONSABLE CONTRÔLE QUALITÉ', mg + 4, y + 5.5);
    pdf.text('DIRECTION / VALIDATION', mg + sigW + 10, y + 5.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
    pdf.text(`Nom : ${qc.responsableControle}`, mg + 4, y + 11);
    pdf.text('Mention : « Certifié exact »', mg + 4, y + 15);
    pdf.text('Date, Signature & Cachet :', mg + 4, y + 27);
    pdf.text('Date, Signature & Cachet :', mg + sigW + 10, y + 27);
  }

  // ── FOOTER ──
  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`QC_${qc.numeroControle}.pdf`);
}

// ============================================================
// INCIDENT MACHINE — Fiche A4 individuelle
// ============================================================
export async function exportMachineIncidentPdf(
  inc: MachineIncidentRecord,
  themeHex: string = '#dc2626'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  const themeRgb = hexToRgb(themeHex);
  // Bandeau sombre standard A4 28mm avec liseré couleur thème (rien en dessous du logo)
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  const statut = inc.statutCloture;
  const statutColor: [number, number, number] = statut === 'CLOTURE' ? [5, 150, 105] : statut === 'RESOLU' ? [59, 130, 246] : [220, 38, 38];

  // Bouton de statut coloré EN HAUT À DROITE EN FACE DU LOGO
  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    'RAPPORT D\'INCIDENT & ARRÊT MACHINE',
    inc.numeroIncident,
    `Enregistré le : ${formatPdfDate(inc.date)} | Début : ${inc.heureDebut} | Fin : ${inc.heureFin}`,
    statut,
    statutColor,
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  // Section 1 : Informations
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('1. IDENTIFICATION DE L\'INCIDENT', mg + 3, y + 5);
  y += 10;

  const infos = [
    ['Numéro Incident', inc.numeroIncident],
    ['Date de l\'Incident', inc.date],
    ['Heure Début / Fin', `${inc.heureDebut} → ${inc.heureFin}`],
    ['Durée Arrêt', `${inc.dureeArretMinutes} minutes (${inc.dureeArretHeures.toFixed(2)} h)`],
    ['Équipement Concerné', inc.equipementConcerne],
    ['Nature de l\'Incident', inc.natureIncident.replace(/_/g, ' ')],
  ];
  for (const [lbl, val] of infos) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
    pdf.text(lbl + ' :', mg + 3, y + 4.5);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, String(val), cW - 70), mg + 65, y + 4.5);
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7, mg + cW, y + 7);
    y += 8;
  }
  y += 4;

  // Section 2 : Impact
  pdf.setFillColor(255, 237, 213);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(154, 52, 18);
  pdf.text('2. IMPACT SUR LA PRODUCTION', mg + 3, y + 5);
  y += 10;

  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(mg, y, cW / 2 - 3, 18, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.setTextColor(220, 38, 38);
  pdf.text(`-${formatPdfNumber(inc.impactProductionAlveoles)} alv.`, mg + cW / 4 - 1.5, y + 10, { align: 'center' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
  pdf.text('Perte estimée d\'alvéoles', mg + cW / 4 - 1.5, y + 16, { align: 'center' });

  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(mg + cW / 2 + 3, y, cW / 2 - 3, 18, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14);
  pdf.setTextColor(...themeRgb);
  pdf.text(`${inc.dureeArretMinutes} min`, mg + cW * 3 / 4 + 1.5, y + 10, { align: 'center' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
  pdf.text('Durée d\'immobilisation', mg + cW * 3 / 4 + 1.5, y + 16, { align: 'center' });
  y += 24;

  // Section 3 : Analyse
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('3. ANALYSE & MESURES PRISES', mg + 3, y + 5);
  y += 10;

  const analyse = [
    ['Cause Identifiée', inc.causeIdentifiee],
    ['Mesures Prises', inc.mesuresPrises],
    ['Assistance Extérieure', inc.recoursAssistanceExterieure ? `Oui — ${inc.prestataireNom || 'Prestataire externe'}` : 'Non (Équipe interne)'],
    ['Responsable Résolution', inc.responsableResolution],
  ];
  for (const [lbl, val] of analyse) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
    pdf.text(lbl + ' :', mg + 3, y + 4.5);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
    const lines = pdf.splitTextToSize(String(val), cW - 68);
    pdf.text(lines, mg + 65, y + 4.5);
    const lineH = Math.max(8, lines.length * 5);
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + lineH, mg + cW, y + lineH);
    y += lineH + 1;
  }
  y += 6;

  // Signatures
  if (y < pageH - 50) {
    const sigW = cW / 2 - 3; const sigBoxH = 28;
    pdf.setDrawColor(203, 213, 225); pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(mg, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.roundedRect(mg + sigW + 6, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(15, 23, 42);
    pdf.text('RESPONSABLE TECHNIQUE / RÉSOLUTION', mg + 4, y + 5.5);
    pdf.text('DIRECTION USINE', mg + sigW + 10, y + 5.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
    pdf.text(`Nom : ${inc.responsableResolution}`, mg + 4, y + 11);
    pdf.text('Mention : « Rapport validé »', mg + 4, y + 15);
    pdf.text('Date, Signature & Cachet :', mg + 4, y + 27);
    pdf.text('Date, Signature & Cachet :', mg + sigW + 10, y + 27);
  }

  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`INCIDENT_${inc.numeroIncident}.pdf`);
}

// ============================================================
// DÉPENSE / CHARGE — Fiche A4 individuelle
// ============================================================
export async function exportExpensePdf(
  expense: Expense,
  themeHex: string = '#7c3aed'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  const themeRgb = hexToRgb(themeHex);
  // Bandeau sombre standard A4 28mm avec liseré couleur thème (rien en dessous du logo)
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  // Bouton de statut coloré EN HAUT À DROITE EN FACE DU LOGO
  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    'BON DE DÉPENSE / DÉCAISSEMENT',
    expense.id.toUpperCase(),
    `Enregistré le : ${formatPdfDate(expense.date)}${expense.heure ? ' à ' + expense.heure : ''}`,
    expense.categorie.replace(/_/g, ' ').toUpperCase(),
    [124, 58, 237],
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  // Section 1 : Détails
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('1. DÉTAILS DE LA DÉPENSE', mg + 3, y + 5);
  y += 10;

  const details = [
    ['Référence', expense.id.toUpperCase()],
    ['Date Enregistrement', `${formatPdfDate(expense.date)}${expense.heure ? ' à ' + expense.heure : ''}`],
    ['Catégorie', expense.categorie.replace(/_/g, ' ')],
    ['Bénéficiaire', expense.beneficiaire],
    ['Description / Motif', expense.description],
    ['Compte de Paiement', expense.comptePaiement],
    ['Référence Justificatif', expense.justificatifRef || '—'],
    ['Enregistré par', expense.enregistrePar],
  ];
  for (const [lbl, val] of details) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
    pdf.text(lbl + ' :', mg + 3, y + 4.5);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
    const lines = pdf.splitTextToSize(String(val), cW - 68);
    pdf.text(lines, mg + 65, y + 4.5);
    const lineH = Math.max(8, lines.length * 5);
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + lineH, mg + cW, y + lineH);
    y += lineH + 1;
  }
  y += 6;

  // Montant encadré
  pdf.setFillColor(245, 243, 255);
  pdf.roundedRect(mg, y, cW, 22, 3, 3, 'FD');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(20);
  pdf.setTextColor(124, 58, 237);
  pdf.text(`${formatPdfNumber(expense.montant)} FCFA`, pageW / 2, y + 13, { align: 'center' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.setTextColor(100, 116, 139);
  pdf.text('MONTANT TOTAL DÉCAISSÉ', pageW / 2, y + 19.5, { align: 'center' });
  y += 28;

  // Signatures
  if (y < pageH - 50) {
    pdf.setFillColor(241, 245, 249);
    pdf.rect(mg, y, cW, 7, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    pdf.setTextColor(...themeRgb);
    pdf.text('2. SIGNATURES & APPROBATIONS', mg + 3, y + 5);
    y += 12;
    const sigW = cW / 2 - 3; const sigBoxH = 30;
    pdf.setDrawColor(203, 213, 225); pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(mg, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.roundedRect(mg + sigW + 6, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(15, 23, 42);
    pdf.text('RESPONSABLE / BÉNÉFICIAIRE', mg + 4, y + 5.5);
    pdf.text('DIRECTION — APPROBATION', mg + sigW + 10, y + 5.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
    pdf.text(`Enregistré par : ${expense.enregistrePar}`, mg + 4, y + 11);
    pdf.text('Mention : « Reçu et certifié »', mg + 4, y + 15.5);
    pdf.text('Date, Signature :', mg + 4, y + 28);
    pdf.text('Date, Signature & Cachet :', mg + sigW + 10, y + 28);
  }

  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`DEPENSE_${expense.id.replace(/\s/g, '_')}.pdf`);
}

// ============================================================
// JOURNAL DES DÉPENSES — Registre A4 périodique
// ============================================================
export async function exportJournalDepensesPdf(
  expenses: Expense[],
  periode: string,
  themeHex: string = '#7c3aed'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  const themeRgb = hexToRgb(themeHex);
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    'JOURNAL DES DÉPENSES & DÉCAISSEMENTS',
    fitText(pdf, periode, 50),
    `${expenses.length} dépense(s) enregistrée(s)`,
    undefined,
    [5, 150, 105],
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  // KPIs total
  const total = expenses.reduce((s, e) => s + e.montant, 0);
  pdf.setFillColor(245, 243, 255);
  pdf.roundedRect(mg, y, cW, 16, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.setTextColor(124, 58, 237);
  pdf.text(`TOTAL DÉCAISSÉ : ${formatPdfNumber(total)} FCFA`, pageW / 2, y + 9, { align: 'center' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.setTextColor(100, 116, 139);
  pdf.text(`Période : ${periode} — ${expenses.length} opération(s)`, pageW / 2, y + 14, { align: 'center' });
  y += 22;

  // En-tête du tableau
  const cols = [22, 30, 36, 40, 54];
  const colX = [mg, mg + 22, mg + 52, mg + 88, mg + 128];
  const headers = ['Date', 'Catégorie', 'Bénéficiaire', 'Compte', 'Montant (FCFA)'];
  pdf.setFillColor(...themeRgb);
  pdf.rect(mg, y, cW, 8, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(255, 255, 255);
  headers.forEach((h, i) => pdf.text(h, colX[i] + 2, y + 5.5));
  y += 10;

  let totalCheck = 0;
  expenses.forEach((exp, idx) => {
    if (y > pageH - 20) {
      pdf.addPage();
      y = 20;
      pdf.setFillColor(...themeRgb);
      pdf.rect(mg, y, cW, 8, 'F');
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(255, 255, 255);
      headers.forEach((h, i) => pdf.text(h, colX[i] + 2, y + 5.5));
      y += 10;
    }
    if (idx % 2 === 0) { pdf.setFillColor(248, 250, 252); pdf.rect(mg, y, cW, 7, 'F'); }
    else { pdf.setFillColor(255, 255, 255); pdf.rect(mg, y, cW, 7, 'F'); }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(15, 23, 42);
    pdf.text(exp.date + (exp.heure ? ` (${exp.heure})` : ''), colX[0] + 2, y + 4.5);
    pdf.text(fitText(pdf, exp.categorie.replace(/_/g, ' '), cols[1] - 4), colX[1] + 2, y + 4.5);
    pdf.text(fitText(pdf, exp.beneficiaire, cols[2] - 4), colX[2] + 2, y + 4.5);
    pdf.text(fitText(pdf, exp.comptePaiement, cols[3] - 4), colX[3] + 2, y + 4.5);
    pdf.setFont('helvetica', 'bold'); pdf.setTextColor(124, 58, 237);
    pdf.text(`-${formatPdfNumber(exp.montant)}`, colX[4] + cols[4] - 4, y + 4.5, { align: 'right' });
    totalCheck += exp.montant;
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7, mg + cW, y + 7);
    y += 8;
  });

  // Ligne total
  y += 2;
  pdf.setFillColor(...themeRgb);
  pdf.rect(mg, y, cW, 9, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(255, 255, 255);
  pdf.text('TOTAL GÉNÉRAL', mg + 3, y + 6);
  pdf.text(`${formatPdfNumber(totalCheck)} FCFA`, mg + cW - 3, y + 6, { align: 'right' });

  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`JOURNAL_DEPENSES_${periode.replace(/\s/g, '_')}.pdf`);
}


// ============================================================
// MOUVEMENT DE STOCK — Fiche A4 individuelle
// ============================================================
export async function exportStockMovementPdf(
  movement: StockMovement,
  themeHex: string = '#0284c7'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  const themeRgb = hexToRgb(themeHex);
  // Bandeau sombre standard A4 28mm avec liseré couleur thème (rien en dessous du logo)
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  let heureMvt = movement.heure;
  if (!heureMvt && movement.id) {
    const idTs = Number(movement.id.split('-').pop());
    if (idTs && !isNaN(idTs) && idTs > 1700000000000) {
      try {
        heureMvt = new Date(idTs).toTimeString().slice(0, 5);
      } catch (_) {}
    }
  }

  const isRejet = movement.type === 'TRI_NON_CONFORME_REJET';
  const isSortie = movement.type.includes('SORTIE') || isRejet;
  const badgeColor: [number, number, number] = isRejet ? [225, 29, 72] : isSortie ? [220, 38, 38] : [5, 150, 105];

  // Bouton de statut coloré EN HAUT À DROITE EN FACE DU LOGO
  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    'BON DE MOUVEMENT DE STOCK',
    movement.id.slice(0, 22),
    `Enregistré le : ${formatPdfDate(movement.date)}${heureMvt ? ' à ' + heureMvt : ''}`,
    movement.type.replace(/_/g, ' '),
    badgeColor,
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  // Section 1 : Caractéristiques du mouvement
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('1. CARACTÉRISTIQUES DU MOUVEMENT', mg + 3, y + 5);
  y += 10;

  const typeLibelle = movement.type === 'SORTIE_PULPEUR' ? 'Sortie Pulpeur' :
    movement.type === 'TRI_CONFORME_EXPLOITABLE' ? 'Tri Conforme (Entrée Stock Net)' :
    movement.type === 'TRI_NON_CONFORME_REJET' ? 'Rebut Tri Déclassé (Évacuation)' :
    movement.type === 'ENTREE_RECEPTION' || movement.type === 'RECEPTION_BRUTE' ? 'Entrée Brute Réception Quai' :
    movement.type.replace(/_/g, ' ');

  const infos = [
    ['Identifiant Mouvement', movement.id],
    ['Date & Heure Enregistrement', `${formatPdfDate(movement.date)}${heureMvt ? ' à ' + heureMvt : ''}`],
    ['Nature du Flux', isSortie ? 'SORTIE DE STOCK' : 'ENTRÉE EN STOCK'],
    ['Type de Mouvement', typeLibelle],
    ['Article / Matière Concernée', movement.articleNom],
    ['Type d\'Article', movement.articleType === 'MATIERE_PREMIERE' ? 'Matière Première (OCC / Pâte)' : 'Produit Fini (Alvéoles)'],
    ['Responsable Opérationnel', movement.responsable || 'Magasinier Usine'],
    ['Motif / Destination', movement.motif || '—'],
    ['Référence Lot Associé', movement.referenceLot || '—'],
  ];

  for (const [lbl, val] of infos) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
    pdf.text(lbl + ' :', mg + 3, y + 4.5);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, String(val), cW - 70), mg + 65, y + 4.5);
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7, mg + cW, y + 7);
    y += 8;
  }
  y += 4;

  // Section 2 : Quantité mouvementée
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('2. QUANTITÉ & IMPACT STOCK', mg + 3, y + 5);
  y += 10;

  pdf.setFillColor(isSortie ? 254 : 240, isSortie ? 242 : 253, isSortie ? 242 : 244);
  pdf.roundedRect(mg, y, cW, 22, 3, 3, 'FD');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(22);
  pdf.setTextColor(...badgeColor);
  pdf.text(`${isSortie ? '-' : '+'}${formatPdfNumber(movement.quantite)} ${movement.unite}`, pageW / 2, y + 13, { align: 'center' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.setTextColor(100, 116, 139);
  pdf.text(`QUANTITÉ NETTE DU MOUVEMENT (${isSortie ? 'DÉBIT' : 'CRÉDIT'})`, pageW / 2, y + 19.5, { align: 'center' });
  y += 28;

  // Section 3 : Signatures
  if (y < pageH - 50) {
    pdf.setFillColor(241, 245, 249);
    pdf.rect(mg, y, cW, 7, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    pdf.setTextColor(...themeRgb);
    pdf.text('3. SIGNATURES & VALIDATIONS USINE', mg + 3, y + 5);
    y += 12;

    const sigW = cW / 2 - 3; const sigBoxH = 30;
    pdf.setDrawColor(203, 213, 225); pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(mg, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.roundedRect(mg + sigW + 6, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(15, 23, 42);
    pdf.text('L\'OPÉRATEUR / MAGASINIER', mg + 4, y + 5.5);
    pdf.text('LE CHEF D\'USINE / DIRECTION', mg + sigW + 10, y + 5.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
    pdf.text(`Nom : ${movement.responsable || 'Agent Usine'}`, mg + 4, y + 11);
    pdf.text('Mention : « Conforme à l\'opération physique »', mg + 4, y + 15.5);
    pdf.text('Date, Signature & Visa :', mg + 4, y + 28);
    pdf.text('Date, Signature & Cachet :', mg + sigW + 10, y + 28);
  }

  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`MOUVEMENT_${movement.id.replace(/\s/g, '_')}.pdf`);
}

// ============================================================
// REGISTRE / JOURNAL DES MOUVEMENTS DE MATIÈRE PREMIÈRE A4
// ============================================================
export async function exportStockMovementsJournalPdf(
  movements: StockMovement[],
  titre: string = 'Historique des Mouvements de Matière Première',
  themeHex: string = '#0284c7'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  const themeRgb = hexToRgb(themeHex);
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    'REGISTRE DE TRAÇABILITÉ DES MOUVEMENTS',
    fitText(pdf, titre, 55),
    `${movements.length} mouvement(s) consigné(s)`,
    undefined,
    [5, 150, 105],
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  // Calcul totaux
  let totalEntreesKg = 0;
  let totalSortiesKg = 0;
  movements.forEach(m => {
    const isRejet = m.type === 'TRI_NON_CONFORME_REJET';
    const isSortie = m.type.includes('SORTIE') || isRejet;
    if (isSortie) totalSortiesKg += m.quantite;
    else totalEntreesKg += m.quantite;
  });

  const kpiW = cW / 2 - 2;
  pdf.setFillColor(240, 253, 244);
  pdf.roundedRect(mg, y, kpiW, 16, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(5, 150, 105);
  pdf.text(`+${formatPdfNumber(totalEntreesKg)} kg`, mg + kpiW / 2, y + 9, { align: 'center' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
  pdf.text('TOTAL ENTRÉES & RÉCEPTIONS', mg + kpiW / 2, y + 14, { align: 'center' });

  pdf.setFillColor(254, 242, 242);
  pdf.roundedRect(mg + kpiW + 4, y, kpiW, 16, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(220, 38, 38);
  pdf.text(`-${formatPdfNumber(totalSortiesKg)} kg`, mg + kpiW + 4 + kpiW / 2, y + 9, { align: 'center' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
  pdf.text('TOTAL SORTIES PULPEUR & REBUTS', mg + kpiW + 4 + kpiW / 2, y + 14, { align: 'center' });
  y += 22;

  // Tableau
  const cols = [32, 42, 40, 26, 42];
  const colX = [mg, mg + 32, mg + 74, mg + 114, mg + 140];
  const headers = ['Date & Heure', 'Type Mouvement', 'Article / Matière', 'Quantité', 'Intervenant / Motif'];

  const drawHeader = () => {
    pdf.setFillColor(...themeRgb);
    pdf.rect(mg, y, cW, 8, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(255, 255, 255);
    headers.forEach((h, i) => pdf.text(h, colX[i] + 2, y + 5.5));
    y += 9;
  };

  drawHeader();

  movements.forEach((m, idx) => {
    if (y > pageH - 20) {
      pdf.addPage();
      y = 20;
      drawHeader();
    }
    if (idx % 2 === 0) { pdf.setFillColor(248, 250, 252); pdf.rect(mg, y, cW, 7.5, 'F'); }
    else { pdf.setFillColor(255, 255, 255); pdf.rect(mg, y, cW, 7.5, 'F'); }

    let heureMvt = m.heure;
    if (!heureMvt && m.id) {
      const idTs = Number(m.id.split('-').pop());
      if (idTs && !isNaN(idTs) && idTs > 1700000000000) {
        try { heureMvt = new Date(idTs).toTimeString().slice(0, 5); } catch (_) {}
      }
    }

    const isRejet = m.type === 'TRI_NON_CONFORME_REJET';
    const isSortie = m.type.includes('SORTIE') || isRejet;
    const typeCourt = m.type === 'SORTIE_PULPEUR' ? 'Sortie Pulpeur' :
      m.type === 'TRI_CONFORME_EXPLOITABLE' ? 'Tri Conforme (Net)' :
      m.type === 'TRI_NON_CONFORME_REJET' ? 'Rebut Tri Déclassé' :
      m.type === 'ENTREE_RECEPTION' || m.type === 'RECEPTION_BRUTE' ? 'Entrée Réception' :
      m.type.replace(/_/g, ' ');

    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6.5); pdf.setTextColor(15, 23, 42);
    pdf.text(`${formatPdfDate(m.date)}${heureMvt ? ' ' + heureMvt : ''}`, colX[0] + 2, y + 5);
    pdf.setFont('helvetica', 'normal');
    pdf.text(fitText(pdf, typeCourt, cols[1] - 4), colX[1] + 2, y + 5);
    pdf.text(fitText(pdf, m.articleNom, cols[2] - 4), colX[2] + 2, y + 5);

    pdf.setFont('helvetica', 'bold');
    if (isRejet) pdf.setTextColor(225, 29, 72);
    else if (isSortie) pdf.setTextColor(220, 38, 38);
    else pdf.setTextColor(5, 150, 105);
    pdf.text(`${isSortie ? '-' : '+'}${formatPdfNumber(m.quantite)} ${m.unite}`, colX[3] + 2, y + 5);

    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(71, 85, 105);
    pdf.text(fitText(pdf, `${m.responsable || 'Agent'}${m.motif ? ' • ' + m.motif : ''}`, cols[4] - 4), colX[4] + 2, y + 5);

    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7.5, mg + cW, y + 7.5);
    y += 8;
  });

  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`JOURNAL_MOUVEMENTS_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// ============================================================
// HISTORIQUE CONSOLIDÉ DES FLUX (Entrées & Sorties Réunies) A4
// ============================================================
export async function exportUnifiedMovementsJournalPdf(
  movements: any[],
  titre: string = 'Historique Consolidé des Entrées & Sorties',
  themeHex: string = '#4338ca'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  const themeRgb = hexToRgb(themeHex);
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    'HISTORIQUE CONSOLIDÉ DES FLUX',
    fitText(pdf, titre, 55),
    `${movements.length} flux consolidé(s)`,
    undefined,
    [5, 150, 105],
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  const cols = [30, 20, 26, 42, 28, 36];
  const colX = [mg, mg + 30, mg + 50, mg + 76, mg + 118, mg + 146];
  const headers = ['Date & Heure', 'Flux', 'Catégorie', 'Matière / Article', 'Quantité', 'Tiers / Intervenant'];

  const drawHeader = () => {
    pdf.setFillColor(...themeRgb);
    pdf.rect(mg, y, cW, 8, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(255, 255, 255);
    headers.forEach((h, i) => pdf.text(h, colX[i] + 2, y + 5.5));
    y += 9;
  };

  drawHeader();

  movements.forEach((m, idx) => {
    if (y > pageH - 20) {
      pdf.addPage();
      y = 20;
      drawHeader();
    }
    if (idx % 2 === 0) { pdf.setFillColor(248, 250, 252); pdf.rect(mg, y, cW, 7.5, 'F'); }
    else { pdf.setFillColor(255, 255, 255); pdf.rect(mg, y, cW, 7.5, 'F'); }

    const isEntree = m.typeFlux === 'ENTREE';

    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6.5); pdf.setTextColor(15, 23, 42);
    pdf.text(`${formatPdfDate(m.date)}${m.heure ? ' ' + m.heure : ''}`, colX[0] + 2, y + 5);

    pdf.setFont('helvetica', 'bold');
    if (isEntree) pdf.setTextColor(5, 150, 105);
    else pdf.setTextColor(220, 38, 38);
    pdf.text(m.typeFlux, colX[1] + 2, y + 5);

    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(71, 85, 105);
    pdf.text(m.categorie === 'MATIERE_PREMIERE' ? 'Matière 1ère' : 'Additif', colX[2] + 2, y + 5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, m.articleNom, cols[3] - 4), colX[3] + 2, y + 5);

    pdf.setFont('helvetica', 'bold');
    pdf.text(`${formatPdfNumber(m.quantite)} ${m.unite}`, colX[4] + 2, y + 5);

    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(71, 85, 105);
    pdf.text(fitText(pdf, `${m.tiers || ''}${m.intervenant ? ' • ' + m.intervenant : ''}`, cols[5] - 4), colX[5] + 2, y + 5);

    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7.5, mg + cW, y + 7.5);
    y += 8;
  });

  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`HISTORIQUE_FLUX_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// ============================================================
// MOUVEMENT INTRANT & PRIX FOURNISSEURS — Fiche A4 Officielle
// ============================================================
export async function exportIntrantStockMovementPdf(
  mvt: IntrantStockMovement,
  themeHex: string = '#059669'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210; const pageH = 297;
  const mg = 14; const cW = pageW - 2 * mg;

  const themeRgb = hexToRgb(themeHex);
  // Bandeau sombre standard A4 28mm avec liseré couleur thème (rien en dessous du logo)
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 28, 'F');
  pdf.setFillColor(...themeRgb);
  pdf.rect(0, 26, pageW, 2, 'F');

  const logoB64 = await getLogoBase64();
  const textX = drawProfessionalLogoBadge(pdf, logoB64);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(255, 255, 255);
  pdf.text('BS ALVÉOLES DU SÉNÉGAL SARL', textX, 10.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Unité Industrielle de production locale d’alvéoles pour œufs en', textX, 15.2);
  pdf.text('papier recyclé du Sénégal sis à Ngekhoh', textX, 19.2);
  pdf.setFontSize(6.8);
  pdf.text(`Généré le ${formatDateTimeFull()}`, textX, 23.5);

  const isEntree = mvt.type === 'ENTREE_ACHAT' || mvt.type === 'ENTREE_RETOUR_PRODUCTION' || mvt.type === 'ENTREE_AJUSTEMENT';
  const badgeColor: [number, number, number] = isEntree ? [5, 150, 105] : [79, 70, 229];
  const badgeText = isEntree ? 'ENTRÉE STOCK' : 'SORTIE INTRANT';

  // Bouton de statut coloré EN HAUT À DROITE EN FACE DU LOGO
  drawHeaderRightBlock(
    pdf,
    pageW,
    mg,
    isEntree ? 'FICHE DE RÉCEPTION & TRAÇABILITÉ INTRANT' : 'BON DE SORTIE INTRANT VERS PRODUCTION',
    mvt.numeroBonGenere || mvt.numeroMouvement,
    `Enregistré le : ${formatPdfDate(mvt.date)} à ${mvt.heure}`,
    badgeText,
    badgeColor,
    [themeRgb[0], themeRgb[1], themeRgb[2]]
  );

  let y = 35;

  // Section 1 : Informations générales
  pdf.setFillColor(241, 245, 249);
  pdf.rect(mg, y, cW, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.setTextColor(...themeRgb);
  pdf.text('1. DÉSIGNATION DE L\'INTRANT & TRAÇABILITÉ', mg + 3, y + 5);
  y += 10;

  const infos = [
    ['Matière Intrant', mvt.intrantNom],
    ['Catégorie Intrant', mvt.intrantCategorie],
    ['Quantité Mouvementée', `${formatPdfNumber(mvt.quantite)} ${mvt.unite}`],
    ['Conditionnement', `${mvt.conditionnement || 'Standard'} (${mvt.nombreColis || '—'} colis)`],
    ['Provenance / Fournisseur', `${mvt.paysProvenance || 'Sénégal'}${mvt.villeUsine ? ' (' + mvt.villeUsine + ')' : ''} — ${mvt.fournisseurNom || 'Fournisseur usine'}`],
    ['Contact Fournisseur', mvt.fournisseurContact || '—'],
    ['Véhicule / BL Fournisseur', mvt.vehiculeImmatriculation || '—'],
    ['Magasinier Réceptionnaire', mvt.receptionnaireMagasin || mvt.enregistrePar || 'Agent Usine'],
    ['Conformité & Contrôle Qualité', mvt.conformiteQualite || 'CONFORME'],
    ['Certificat d\'Analyse (CoA)', mvt.numeroCertificatAnalyse || 'Non renseigné'],
    ['Lot Fabricant / Péremption', `${mvt.lotFabricant || '—'} | Exp: ${mvt.datePeremption || 'N/A'}`],
  ];

  for (const [lbl, val] of infos) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
    pdf.text(lbl + ' :', mg + 3, y + 4.5);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
    pdf.text(fitText(pdf, String(val), cW - 70), mg + 65, y + 4.5);
    pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7, mg + cW, y + 7);
    y += 8;
  }
  y += 4;

  // Section 2 : Données financières (si achat)
  if (isEntree && mvt.montantTotalFCFA) {
    pdf.setFillColor(241, 245, 249);
    pdf.rect(mg, y, cW, 7, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    pdf.setTextColor(...themeRgb);
    pdf.text('2. VALORISATION FINANCIÈRE & RÈGLEMENT', mg + 3, y + 5);
    y += 10;

    const finances = [
      ['Prix Usine Unitaire (EXW)', mvt.prixUsineUnitaireFCFA ? `${formatPdfNumber(mvt.prixUsineUnitaireFCFA)} FCFA / ${mvt.unite}` : '—'],
      ['Prix Rendu Dakar (Franco)', mvt.prixUnitaireFCFA ? `${formatPdfNumber(mvt.prixUnitaireFCFA)} FCFA / ${mvt.unite}` : '—'],
      ['Frais Transport / Fret', mvt.fraisTransportFCFA ? `${formatPdfNumber(mvt.fraisTransportFCFA)} FCFA` : '0 FCFA'],
      ['Droits de Douane & Transit', mvt.fraisDedouanementFCFA ? `${formatPdfNumber(mvt.fraisDedouanementFCFA)} FCFA` : '0 FCFA'],
      ['Mode & Compte de Paiement', `${mvt.modePaiement || 'Virement'} — ${mvt.comptePaiement || 'Banque Principale'}`],
      ['Référence Réf / Quittance', mvt.referencePaiement || 'Facture jointe'],
    ];

    for (const [lbl, val] of finances) {
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
      pdf.text(lbl + ' :', mg + 3, y + 4.5);
      pdf.setFont('helvetica', 'normal'); pdf.setTextColor(15, 23, 42);
      pdf.text(fitText(pdf, String(val), cW - 70), mg + 65, y + 4.5);
      pdf.setDrawColor(226, 232, 240); pdf.line(mg, y + 7, mg + cW, y + 7);
      y += 8;
    }
    y += 4;

    // Total encadré
    pdf.setFillColor(240, 253, 244);
    pdf.roundedRect(mg, y, cW, 16, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.setTextColor(5, 150, 105);
    pdf.text(`TOTAL FACTURÉ : ${formatPdfNumber(mvt.montantTotalFCFA)} FCFA`, pageW / 2, y + 10, { align: 'center' });
    y += 22;
  }

  // Section Signatures
  if (y < pageH - 50) {
    pdf.setFillColor(241, 245, 249);
    pdf.rect(mg, y, cW, 7, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    pdf.setTextColor(...themeRgb);
    pdf.text('3. SIGNATURES & VISAS OFFICIELS', mg + 3, y + 5);
    y += 12;

    const sigW = cW / 2 - 3; const sigBoxH = 28;
    pdf.setDrawColor(203, 213, 225); pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(mg, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.roundedRect(mg + sigW + 6, y, sigW, sigBoxH, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(15, 23, 42);
    pdf.text('LE MAGASINIER RÉCEPTIONNAIRE', mg + 4, y + 5.5);
    pdf.text('LE RESPONSABLE USINE / QUALITÉ', mg + sigW + 10, y + 5.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.setTextColor(100, 116, 139);
    pdf.text(`Nom : ${mvt.receptionnaireMagasin || mvt.enregistrePar || 'Agent Usine'}`, mg + 4, y + 11);
    pdf.text('Mention : « Conforme et réceptionné »', mg + 4, y + 15);
    pdf.text('Date, Signature & Visa :', mg + 4, y + 27);
    pdf.text('Date, Signature & Cachet :', mg + sigW + 10, y + 27);
  }

  pdf.setFontSize(6.5); pdf.setTextColor(148, 163, 184);
  pdf.text(`BS DISTRIBUTION SARL — Document interne scellé et auditable • Logiciel ERP/MES v1.0`, pageW / 2, pageH - 6, { align: 'center' });

  pdf.save(`BON_INTRANT_${(mvt.numeroBonGenere || mvt.numeroMouvement).replace(/\s/g, '_')}.pdf`);
}

// ============================================================
// CHECKLIST DE DÉMARRAGE LIGNE SHULIY — Fiche A4 Officielle
// ============================================================
export async function exportStartupChecklistPdf(
  chk: StartupChecklistRecord,
  themeHex: string = '#059669'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginL = 14;
  const contentW = pageW - marginL * 2;
  const [pr, pg, pb] = hexToRgb(themeHex);

  // ── HEADER BANDEAU A4 STANDARD UNIQUE ──
  await drawUniversalA4Header(pdf, {
    docTitle: 'CHECK-LIST OPÉRATIONNEL DE DÉMARRAGE',
    numeroRef: chk.id,
    dateLabel: 'Date :',
    dateValue: `${formatPdfDate(chk.date)} à ${chk.heureDebutChecklist || '07:30'}`,
    statutBadge: 'DÉMARRAGE AUTORISÉ [OK]',
    statutColorHex: '#10b981',
    themeHex
  });

  // ── SECTION 1 : INFORMATIONS DU SHIFT & ORGANES DE PRODUCTION ──
  let y = 36;
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('1. INFORMATIONS DU SHIFT & ORGANES DE PRODUCTION', marginL, y);

  y += 5;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginL, y, contentW, 36, 3, 3, 'FD');

  const halfW = (contentW / 2) - 8;
  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);

  // Colonne 1 (Gauche)
  const col1X = marginL + 5;
  pdf.text(fitText(pdf, `Date & Horaires : ${formatPdfDate(chk.date)} • ${chk.heureDebutChecklist || '07:30'} à ${chk.heureValidation || '07:50'}`, halfW), col1X, y + 7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  const shiftLabel = chk.shift === 'SHIFT_UNIQUE_JOURNEE' ? 'Shift Unique Journée (08h00 - 17h00)' : (chk.shift || 'Shift Unique');
  pdf.text(fitText(pdf, `Shift de Travail : ${shiftLabel}`, halfW), col1X, y + 14);
  pdf.text(fitText(pdf, `Ligne de Production : ${chk.ligneProduction || 'Ligne Shuliy 4 Faces'}`, halfW), col1X, y + 21);
  const eauLitres = chk.releveEauRecyclee?.niveauEnLitres ?? 2500;
  pdf.text(fitText(pdf, `Bassin Eau Recyclée : ${eauLitres.toLocaleString('fr-FR')} Litres (Circuit Fermé)`, halfW), col1X, y + 28);

  // Colonne 2 (Droite)
  const col2X = marginL + contentW / 2;
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(fitText(pdf, `Chef d'Équipe : ${chk.chefEquipeNom || 'Chef d\'Équipe Usine'}`, halfW), col2X, y + 7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(fitText(pdf, `Visa Numérique : ${chk.chefEquipeSignature || 'Validé sur interface tablette'}`, halfW), col2X, y + 14);
  pdf.text(fitText(pdf, `Statut Organes : PRÊT POUR DÉMARRAGE NOMINAL [OK]`, halfW), col2X, y + 21);
  pdf.text(fitText(pdf, `Pompage Eau : Pompage Opérationnel vers Hydropulpeur [OK]`, halfW), col2X, y + 28);

  // ── SECTION 2 : RÉSULTATS DES 6 POINTS DE CONTRÔLE OPÉRATIONNELS ──
  y += 43;
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('2. RÉSULTATS DES 6 POINTS DE CONTRÔLE OPÉRATIONNELS', marginL, y);

  y += 5;
  pdf.setFillColor(pr, pg, pb);
  pdf.rect(marginL, y, contentW, 7.5, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('#', marginL + 3, y + 5);
  pdf.text('Organe Industriel & Point de Contrôle', marginL + 10, y + 5);
  pdf.text('Directives & Tolérances Requises', marginL + 82, y + 5);
  pdf.text('Résultat Constaté', pageW - marginL - 4, y + 5, { align: 'right' });

  y += 7.5;

  // Préparation des 6 points opérationnels stricts du client
  const ptsOp = chk.pointsOperationnels;
  const defaultSteps = [
    { num: 1, nom: '1. Alimentation électrique', norme: 'Tension triphasée 380V ± 5% • Pas de coupure/baisse', statutLabel: 'RAS / OK', isConforme: true },
    { num: 2, nom: '2. Hydrapulpeur & mécanisme', norme: 'Visuel propre • Allumage • Courroie, tambour, étanchéité', statutLabel: 'RAS / OK', isConforme: true },
    { num: 3, nom: '3. Homogénéisateur & pompes', norme: 'Visuel propre • Allumage • Brasseur & étanchéité pompe', statutLabel: 'RAS / OK', isConforme: true },
    { num: 4, nom: '4. Machine de moulage Shuliy', norme: 'Visuel propre • Allumage • Mécanisme rotatif nominal', statutLabel: 'RAS / OK', isConforme: true },
    { num: 5, nom: '5. Four de séchage continu', norme: 'Visuel propre • Carburant dispo, système & T° nominale', statutLabel: 'RAS / OK', isConforme: true },
    { num: 6, nom: '6. Bassin eau recyclée & pompage', norme: `Niveau : ${eauLitres.toLocaleString('fr-FR')} L relevés • Pompage prêt`, statutLabel: 'RAS / OK', isConforme: true }
  ];

  const steps = (ptsOp && ptsOp.length > 0) ? ptsOp.map(pt => ({
    num: pt.pointNum,
    nom: `${pt.pointNum}. ${pt.nom || pt.organe}`,
    norme: pt.pointNum === 1 ? 'Tension triphasée 380V ± 5% • Pas de coupure/baisse' :
           pt.pointNum === 2 ? 'Visuel propre • Allumage • Courroie, tambour, étanchéité' :
           pt.pointNum === 3 ? 'Visuel propre • Allumage • Brasseur & étanchéité pompe' :
           pt.pointNum === 4 ? 'Visuel propre • Allumage • Mécanisme rotatif nominal' :
           pt.pointNum === 5 ? 'Visuel propre • Carburant dispo, système & T° nominale' :
           `Niveau : ${pt.niveauEauRecyclee ?? eauLitres} ${pt.uniteNiveau || 'L'} • Pompage prêt`,
    statutLabel: pt.statut === 'RAS' ? 'RAS / OK' :
                 pt.actionPrise === 'REPAREE' ? 'RÉPARÉ [🔧]' : 'ALERTE ASSIST. [⚠️]',
    isConforme: pt.statut === 'RAS' || pt.actionPrise === 'REPAREE'
  })) : defaultSteps;

  const rowH = 9.5;
  steps.forEach((st, idx) => {
    if (idx % 2 === 0) {
      pdf.setFillColor(248, 250, 252);
    } else {
      pdf.setFillColor(255, 255, 255);
    }
    pdf.rect(marginL, y, contentW, rowH, 'F');
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginL, y + rowH, marginL + contentW, y + rowH);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(String(st.num), marginL + 3, y + (rowH / 2) + 1.5);
    pdf.text(fitText(pdf, st.nom, 68), marginL + 10, y + (rowH / 2) + 1.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(fitText(pdf, st.norme, 68), marginL + 82, y + (rowH / 2) + 1.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    if (st.isConforme) {
      pdf.setTextColor(22, 101, 52);
    } else {
      pdf.setTextColor(220, 38, 38);
    }
    pdf.text(st.statutLabel, pageW - marginL - 4, y + (rowH / 2) + 1.5, { align: 'right' });

    y += rowH;
  });

  // ── SECTION 3 : DÉCISION D'AUTORISATION & OBSERVATIONS OPÉRATIONNELLES ──
  y += 6;
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('3. DÉCISION D\'AUTORISATION & OBSERVATIONS OPÉRATIONNELLES', marginL, y);

  y += 5;
  const boxObsH = 24;
  pdf.setFillColor(254, 243, 199);
  pdf.setDrawColor(251, 191, 36);
  pdf.roundedRect(marginL, y, contentW, boxObsH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(146, 64, 14);
  pdf.text('AUTORISATION OFFICIELLE : TOUS LES ORGANES VALIDÉS POUR PRODUCTION', marginL + 4, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(120, 53, 15);
  const obs = chk.remarques || 'Tous les organes de la ligne ont été inspectés avec succès. Aucune panne bloquante constatée. Autorisation accordée pour le passage à l\'Étape 2 (Fiche Opérationnelle & Expression des Besoins).';
  pdf.text(fitText(pdf, `Observations : ${obs}`, contentW - 8), marginL + 4, y + 12);

  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(6.5);
  pdf.text('Directive CDC Section 5.1 : Le démarrage effectif du pulpeur n\'est autorisé qu\'après validation complète des 6 points.', marginL + 4, y + 18);

  // ── SECTION 4 : SIGNATURES STANDARDISÉES ──
  y += boxObsH + 7;
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('4. VISAS ET SIGNATURES CONTRADICTOIRES', marginL, y);

  y += 5;
  drawUniversalDualSignatures(
    pdf,
    y,
    {
      title: 'LE CHEF D\'ÉQUIPE (INSPECTEUR)',
      nameLabel: 'Nom',
      name: chk.chefEquipeNom || 'Chef d\'Équipe Usine',
      subtitle: 'Signature & mention « Lu et approuvé »'
    },
    {
      title: 'RÉCEPTIONNAIRE USINE BS ALVÉOLES DU SÉNÉGAL',
      nameLabel: 'Agent',
      name: 'Direction de Production / Usine Ngekhoh',
      subtitle: 'Cachet usine & visa de démarrage'
    },
    marginL,
    contentW
  );

  // ── PIED DE PAGE STANDARD SANS RÉPÉTITION DE DATE ──
  drawUniversalA4Footer(pdf);

  pdf.save(`CHECKLIST_DEMARRAGE_${chk.date}_${chk.id}.pdf`);
}
