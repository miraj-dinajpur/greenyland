import { Resend } from "resend";
import { BRAND_CONFIG, formatBDT, formatDhakaDateTime } from "@greennest/shared";
import { env } from "../config/env.js";

const resendClient =
  env.RESEND_API_KEY && !env.RESEND_API_KEY.startsWith("re_your_")
    ? new Resend(env.RESEND_API_KEY)
    : null;

async function sendEmailSafe(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  if (!resendClient) {
    if (env.NODE_ENV !== "test") {
      console.info(`[Email Preview] Subject="${params.subject}" (Resend not configured)`);
    }
    return;
  }

  try {
    await resendClient.emails.send({
      from: env.EMAIL_FROM,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });
  } catch (err) {
    console.error("Failed to send transactional email:", err instanceof Error ? err.message : "Unknown error");
  }
}

function wrapEmailLayout(title: string, bodyHtml: string): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f7f5f0; padding:24px; color:#1f2e24;">
      <div style="max-width:600px; margin:0 auto; background:#ffffff; border-radius:12px; border:1px solid #e3dfd4; overflow:hidden;">
        <div style="background:#1e4620; color:#f7f5f0; padding:20px 24px;">
          <h1 style="margin:0; font-size:20px; font-weight:600;">${BRAND_CONFIG.name}</h1>
          <p style="margin:4px 0 0; font-size:13px; opacity:0.85;">${title}</p>
        </div>
        <div style="padding:24px; line-height:1.6; font-size:14px;">
          ${bodyHtml}
        </div>
        <div style="background:#f3f0e8; padding:16px 24px; font-size:12px; color:#5e6b61;">
          All amounts in BDT (৳) • Times in Asia/Dhaka (BST) • ${BRAND_CONFIG.name} Bangladesh
        </div>
      </div>
    </div>
  `;
}

export async function sendOrderPlacedEmail(params: {
  to: string;
  customerName: string;
  orderNumber: string;
  totalAmountPaisa: number;
  paymentMethod: string;
  placedAt: Date;
}): Promise<void> {
  await sendEmailSafe({
    to: params.to,
    subject: `${BRAND_CONFIG.name} Order Received — ${params.orderNumber}`,
    html: wrapEmailLayout(
      "Order Confirmation",
      `
        <p>Dear ${params.customerName},</p>
        <p>Thank you for ordering from <strong>${BRAND_CONFIG.name}</strong>! We have received your order <strong>${params.orderNumber}</strong>.</p>
        <ul>
          <li><strong>Order Date:</strong> ${formatDhakaDateTime(params.placedAt)}</li>
          <li><strong>Total Payable:</strong> ${formatBDT(params.totalAmountPaisa)}</li>
          <li><strong>Payment Method:</strong> ${params.paymentMethod}</li>
        </ul>
        <p>${
          params.paymentMethod === "COD"
            ? "Our nursery team will confirm your order shortly before dispatch."
            : "Your payment submission is currently pending manual verification by our team."
        }</p>
      `,
    ),
  });
}

export async function sendPaymentStatusEmail(params: {
  to: string;
  customerName: string;
  orderNumber: string;
  status: "VERIFIED" | "REJECTED";
  note?: string | null;
}): Promise<void> {
  const isVerified = params.status === "VERIFIED";
  await sendEmailSafe({
    to: params.to,
    subject: `${BRAND_CONFIG.name} Payment ${isVerified ? "Verified" : "Requires Attention"} — ${params.orderNumber}`,
    html: wrapEmailLayout(
      isVerified ? "Payment Verified & Order Confirmed" : "Payment Verification Update",
      `
        <p>Dear ${params.customerName},</p>
        <p>${
          isVerified
            ? `Your payment for order <strong>${params.orderNumber}</strong> has been verified and your order is now confirmed for preparation.`
            : `Your recent payment submission for order <strong>${params.orderNumber}</strong> could not be verified.`
        }</p>
        ${params.note ? `<p><strong>Note:</strong> ${params.note}</p>` : ""}
        ${
          !isVerified
            ? `<p>Please sign in to your account order page to submit a corrected Transaction ID.</p>`
            : ""
        }
      `,
    ),
  });
}

export async function sendOrderStatusEmail(params: {
  to: string;
  customerName: string;
  orderNumber: string;
  status: string;
}): Promise<void> {
  await sendEmailSafe({
    to: params.to,
    subject: `${BRAND_CONFIG.name} Order ${params.status} — ${params.orderNumber}`,
    html: wrapEmailLayout(
      `Order Status: ${params.status}`,
      `
        <p>Dear ${params.customerName},</p>
        <p>Your order <strong>${params.orderNumber}</strong> has been updated to <strong>${params.status}</strong>.</p>
        ${
          params.status === "DELIVERED"
            ? `<p>Thank you for growing with ${BRAND_CONFIG.name}! We hope your plants thrive.</p>`
            : ""
        }
      `,
    ),
  });
}
