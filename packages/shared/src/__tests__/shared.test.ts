import { describe, expect, it } from "vitest";
import {
  bdPhoneSchema,
  calculateDiscountPercent,
  checkoutSubmitSchema,
  formatBDT,
  maskPhone,
  maskTransactionId,
  normalizeBdPhone,
  normalizeTransactionId,
  normalizedTrxIdSchema,
  paisaToTaka,
  takaToPaisa,
} from "../index.js";

describe("Money (integer paisa) & BDT formatting utilities", () => {
  it("converts Taka to integer paisa accurately (৳100 = 10000 paisa)", () => {
    expect(takaToPaisa(100)).toBe(10000);
    expect(takaToPaisa(125.5)).toBe(12550);
    expect(takaToPaisa(19.99)).toBe(1999);
    expect(paisaToTaka(10000)).toBe(100);
  });

  it("formats BDT without floating-point errors", () => {
    expect(formatBDT(10000)).toBe("৳100");
    expect(formatBDT(12550)).toBe("৳125.50");
    expect(formatBDT(109000)).toBe("৳1,090");
    expect(formatBDT(0)).toBe("৳0");
  });

  it("computes integer discount percentage", () => {
    expect(calculateDiscountPercent(100000, 80000)).toBe(20);
    expect(calculateDiscountPercent(100000, null)).toBe(0);
    expect(calculateDiscountPercent(100000, 100000)).toBe(0);
  });
});

describe("Bangladesh phone, TrxID normalization & privacy masking", () => {
  it("normalizes Bangladesh phone formats and validates 11-digit numbers", () => {
    expect(normalizeBdPhone("+880 1712-345678")).toBe("01712345678");
    expect(bdPhoneSchema.parse("8801812345678")).toBe("01812345678");
    expect(() => bdPhoneSchema.parse("01112345678")).toThrow();
  });

  it("normalizes and masks Transaction IDs and sender phones", () => {
    expect(normalizeTransactionId("  bkx9a21z  ")).toBe("BKX9A21Z");
    expect(normalizedTrxIdSchema.parse("  trx889900  ")).toBe("TRX889900");
    expect(() => normalizedTrxIdSchema.parse("TRX 123")).toThrow();
    expect(maskPhone("01712345678")).toBe("017****5678");
    expect(maskTransactionId("BKH9X2K10A")).toBe("****K10A");
  });

  it("requires mfsPayment details for bKash/Nagad checkout but not COD", () => {
    const baseAddress = {
      label: "Home",
      recipientName: "Tariq Hasan",
      phone: "01712345678",
      division: "Dhaka",
      district: "Dhaka",
      upazila: "Dhanmondi",
      area: "Road 9A",
      streetAddress: "House 12, Flat 4B",
      isDefault: true,
    };

    expect(() =>
      checkoutSubmitSchema.parse({
        shippingAddress: baseAddress,
        shippingZoneId: "zone_1",
        paymentMethod: "BKASH",
      }),
    ).toThrow();

    const codParsed = checkoutSubmitSchema.parse({
      shippingAddress: baseAddress,
      shippingZoneId: "zone_1",
      paymentMethod: "COD",
    });
    expect(codParsed.paymentMethod).toBe("COD");
  });
});
