import { z } from "zod";
import {
  bdPhoneSchema,
  normalizedTrxIdSchema,
  paisaSchema,
  positivePaisaSchema,
} from "./common.js";
import { BD_DIVISION_NAMES } from "../constants/bd-locations.js";

export const addressInputSchema = z.object({
  label: z.string().trim().min(1).max(40).default("Home"),
  recipientName: z.string().trim().min(2).max(100),
  phone: bdPhoneSchema,
  division: z
    .string()
    .trim()
    .refine((val) => BD_DIVISION_NAMES.includes(val), {
      message: "Please select a valid Bangladesh division.",
    }),
  district: z.string().trim().min(2).max(60),
  upazila: z.string().trim().min(2).max(80),
  area: z.string().trim().min(2).max(100),
  streetAddress: z.string().trim().min(5).max(300),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Postal code must be 4 digits.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  isDefault: z.boolean().default(false),
});

export const cartItemInputSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1).optional().nullable(),
  quantity: z.number().int().min(1).max(50),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

export const paymentMethodEnum = z.enum(["BKASH", "NAGAD", "COD"]);

export const checkoutSubmitSchema = z
  .object({
    shippingAddress: addressInputSchema,
    shippingZoneId: z.string().min(1),
    paymentMethod: paymentMethodEnum,
    buyNowItem: cartItemInputSchema.optional(),
    customerNote: z.string().trim().max(500).optional(),
    mfsPayment: z
      .object({
        senderPhone: bdPhoneSchema,
        transactionId: normalizedTrxIdSchema,
        submittedAmountPaisa: positivePaisaSchema,
      })
      .optional(),
  })
  .refine(
    (data) => {
      if (data.paymentMethod === "COD") return true;
      return data.mfsPayment !== undefined;
    },
    {
      message: "Sender phone, Transaction ID, and amount are required for bKash/Nagad.",
      path: ["mfsPayment"],
    },
  );

export const resubmitMfsPaymentSchema = z.object({
  method: z.enum(["BKASH", "NAGAD"]),
  senderPhone: bdPhoneSchema,
  transactionId: normalizedTrxIdSchema,
  submittedAmountPaisa: positivePaisaSchema,
});

export const adminVerifyMfsPaymentSchema = z.object({
  method: z.enum(["BKASH", "NAGAD"]),
  transactionId: normalizedTrxIdSchema,
  verifiedSenderPhone: bdPhoneSchema,
  receivedAmountPaisa: positivePaisaSchema,
  verificationNote: z.string().trim().max(500).optional(),
});

export const adminRejectPaymentSchema = z.object({
  verificationNote: z.string().trim().min(3).max(500),
});

export const adminCollectCodPaymentSchema = z.object({
  receivedAmountPaisa: positivePaisaSchema,
  verificationNote: z.string().trim().max(500).optional(),
});

export const adminRefundPaymentSchema = z.object({
  refundedAmountPaisa: positivePaisaSchema,
  refundNote: z.string().trim().min(3).max(500),
});

export const adminCancelOrderSchema = z.object({
  cancellationReason: z.string().trim().min(3).max(300),
  restockPhysicalItems: z.boolean().default(false),
});

export const adminUpdateOrderStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"]),
  adminNote: z.string().trim().max(500).optional(),
});

export const createReturnSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  note: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        orderItemId: z.string().min(1),
        quantityReturned: z.number().int().min(1),
        condition: z.enum(["SALABLE", "DAMAGED"]),
        note: z.string().trim().max(300).optional(),
      }),
    )
    .min(1),
});

export const storeSettingsInputSchema = z.object({
  brandName: z.string().trim().min(2).max(80),
  supportEmail: z.string().email(),
  supportPhone: z.string().trim().min(6).max(40),
  businessAddress: z.string().trim().min(5).max(300),
  bkashNumber: z.string().trim().min(6).max(40),
  bkashInstructions: z.string().trim().max(1000),
  nagadNumber: z.string().trim().min(6).max(40),
  nagadInstructions: z.string().trim().max(1000),
  isBkashEnabled: z.boolean(),
  isNagadEnabled: z.boolean(),
  isCodEnabled: z.boolean(),
  lowStockThreshold: z.number().int().min(0).max(500),
});

export const shippingZoneInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  divisions: z.array(z.string().trim().min(2)).min(1),
  chargePaisa: paisaSchema,
  estimatedDays: z.string().trim().min(1).max(60),
  isActive: z.boolean().default(true),
});

export const stockAdjustmentSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1).optional().nullable(),
  onHandDelta: z.number().int().refine((n) => n !== 0, {
    message: "Stock adjustment delta cannot be zero.",
  }),
  reason: z.enum(["RESTOCK", "MANUAL_ADJUSTMENT"]),
  note: z.string().trim().min(3).max(300),
});

export const reviewInputSchema = z.object({
  productId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(5).max(1000),
});

export const newsletterSchema = z.object({
  email: z.string().trim().email(),
});
