import PDFDocument from "pdfkit";
import {
  BRAND_CONFIG,
  formatBDT,
  formatDhakaDateTime,
  maskPhone,
  maskTransactionId,
} from "@greennest/shared";

export interface InvoiceData {
  invoiceNumber: string;
  orderNumber: string;
  placedAt: Date;
  status: string;
  shippingName: string;
  shippingPhone: string;
  streetAddress: string;
  area: string;
  upazila: string;
  district: string;
  division: string;
  postalCode?: string | null;
  subtotalPaisa: number;
  discountTotalPaisa: number;
  shippingChargePaisa: number;
  totalAmountPaisa: number;
  items: Array<{
    productName: string;
    sku: string;
    variantLabel?: string | null;
    quantity: number;
    unitPricePaisa: number;
    discountAmountPaisa: number;
    lineTotalPaisa: number;
  }>;
  payment?: {
    method: string;
    status: string;
    senderPhone?: string | null;
    normalizedTransactionId?: string | null;
  } | null;
  storeSettings?: {
    brandName: string;
    supportEmail: string;
    supportPhone: string;
    businessAddress: string;
  } | null;
}

export function generateInvoicePdfBuffer(data: InvoiceData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const store = data.storeSettings ?? {
      brandName: BRAND_CONFIG.name,
      supportEmail: BRAND_CONFIG.defaultSupportEmail,
      supportPhone: BRAND_CONFIG.defaultSupportPhone,
      businessAddress: BRAND_CONFIG.defaultBusinessAddress,
    };

    // Header
    doc.fontSize(22).fillColor("#1e4620").text(store.brandName, 48, 48);
    doc
      .fontSize(9)
      .fillColor("#4b5563")
      .text(store.businessAddress, 48, 76)
      .text(`Phone: ${store.supportPhone} | Email: ${store.supportEmail}`, 48, 90);

    doc
      .fontSize(16)
      .fillColor("#111827")
      .text("INVOICE", 400, 48, { align: "right" })
      .fontSize(9)
      .fillColor("#4b5563")
      .text(`Invoice #: ${data.invoiceNumber}`, 350, 72, { align: "right" })
      .text(`Order #: ${data.orderNumber}`, 350, 85, { align: "right" })
      .text(`Date (BST): ${formatDhakaDateTime(data.placedAt)}`, 350, 98, { align: "right" })
      .text(`Order Status: ${data.status}`, 350, 111, { align: "right" });

    doc.moveTo(48, 132).lineTo(547, 132).strokeColor("#d1d5db").stroke();

    // Bill / Ship To & Payment Summary
    doc.fontSize(11).fillColor("#1e4620").text("Deliver To", 48, 148);
    doc
      .fontSize(9.5)
      .fillColor("#111827")
      .text(data.shippingName, 48, 166)
      .text(`Phone: ${data.shippingPhone}`, 48, 180)
      .text(data.streetAddress, 48, 194, { width: 240 })
      .text(
        `${data.area}, ${data.upazila}, ${data.district}, ${data.division}${
          data.postalCode ? ` - ${data.postalCode}` : ""
        }`,
        48,
        214,
        { width: 240 },
      );

    doc.fontSize(11).fillColor("#1e4620").text("Payment Summary", 330, 148);
    doc
      .fontSize(9.5)
      .fillColor("#111827")
      .text(`Method: ${data.payment?.method ?? "N/A"}`, 330, 166)
      .text(`Payment Status: ${data.payment?.status ?? "N/A"}`, 330, 180);

    if (data.payment?.senderPhone) {
      doc.text(`Sender: ${maskPhone(data.payment.senderPhone) ?? "-"}`, 330, 194);
    }
    if (data.payment?.normalizedTransactionId) {
      doc.text(
        `TrxID: ${maskTransactionId(data.payment.normalizedTransactionId) ?? "-"}`,
        330,
        208,
      );
    }

    // Table Header
    let y = 258;
    doc.rect(48, y, 499, 24).fill("#1e4620");
    doc
      .fontSize(9.5)
      .fillColor("#ffffff")
      .text("Item", 56, y + 7)
      .text("SKU", 260, y + 7)
      .text("Qty", 345, y + 7, { width: 35, align: "right" })
      .text("Unit", 390, y + 7, { width: 70, align: "right" })
      .text("Total", 470, y + 7, { width: 70, align: "right" });

    y += 30;
    doc.fillColor("#111827").fontSize(9);

    for (const item of data.items) {
      const label = item.variantLabel
        ? `${item.productName} (${item.variantLabel})`
        : item.productName;
      doc.text(label, 56, y, { width: 198 });
      doc.text(item.sku, 260, y, { width: 80 });
      doc.text(String(item.quantity), 345, y, { width: 35, align: "right" });
      doc.text(formatBDT(item.unitPricePaisa), 390, y, { width: 70, align: "right" });
      doc.text(formatBDT(item.lineTotalPaisa), 470, y, { width: 70, align: "right" });

      y += 24;
      doc.moveTo(48, y - 4).lineTo(547, y - 4).strokeColor("#e5e7eb").stroke();
    }

    // Totals
    y += 12;
    doc
      .fontSize(9.5)
      .fillColor("#374151")
      .text("Subtotal:", 360, y, { width: 100, align: "right" })
      .text(formatBDT(data.subtotalPaisa), 470, y, { width: 70, align: "right" });

    y += 18;
    doc
      .text("Item Discounts:", 360, y, { width: 100, align: "right" })
      .text(`-${formatBDT(data.discountTotalPaisa)}`, 470, y, { width: 70, align: "right" });

    y += 18;
    doc
      .text("Delivery Charge:", 360, y, { width: 100, align: "right" })
      .text(formatBDT(data.shippingChargePaisa), 470, y, { width: 70, align: "right" });

    y += 22;
    doc
      .fontSize(11.5)
      .fillColor("#1e4620")
      .text("Total Payable:", 340, y, { width: 120, align: "right" })
      .text(formatBDT(data.totalAmountPaisa), 470, y, { width: 70, align: "right" });

    doc
      .fontSize(8.5)
      .fillColor("#6b7280")
      .text(
        `Thank you for choosing ${store.brandName}. Live plant care support: ${store.supportEmail}`,
        48,
        760,
        { align: "center", width: 499 },
      );

    doc.end();
  });
}
