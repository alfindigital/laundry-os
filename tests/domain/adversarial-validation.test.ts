import { describe, it, expect } from "vitest";
import {
  customerPhoneSchema,
  positiveWeightSchema,
  createOrderItemSchema,
  createOrderSchema,
  updateOrderStatusSchema,
} from "../../src/domain/validation";

describe("Adversarial Zod Validation Suite", () => {
  const validOutletId = "018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f61";
  const validServiceId = "018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f60";

  // =========================================================================
  // 1. Phone Number Schema Adversarial Tests
  // =========================================================================
  describe("customerPhoneSchema - Adversarial Inputs", () => {
    describe("Valid Phone Numbers (Boundary & Standard)", () => {
      const validCases = [
        "0812345678", // Minimum 08 format (10 digits: 08 + 8)
        "08123456789", // 11 digits
        "081234567890", // 12 digits
        "0812345678901", // 13 digits
        "08123456789012", // 14 digits
        "081234567890123", // Maximum 08 format (15 digits: 08 + 13)
        "62812345678", // Minimum 628 format (11 digits: 628 + 8)
        "628123456789", // 12 digits
        "6281234567890", // 13 digits
        "6281234567890123", // Maximum 628 format (16 digits: 628 + 13)
      ];

      validCases.forEach((phone) => {
        it(`should accept valid phone: ${phone} (len=${phone.length})`, () => {
          const result = customerPhoneSchema.safeParse(phone);
          expect(result.success).toBe(true);
        });
      });
    });

    describe("Invalid Phone Prefixes (Adversarial)", () => {
      const invalidPrefixes = [
        "07123456789", // 07 prefix (Telkom Flexi / landline)
        "09123456789", // 09 prefix (reserved / satellite)
        "01123456789", // 01 prefix
        "02123456789", // 021 prefix (Jakarta landline)
        "03123456789", // 031 prefix (Surabaya landline)
        "60123456789", // 608 / Malaysia prefix
        "61812345678", // 618 / Australia prefix
        "18001234567", // US toll-free
        "81234567890", // Missing leading 0 or 62
        "+6281234567890", // Leading '+' not supported by raw regex
        "00628123456789", // International 00 prefix
      ];

      invalidPrefixes.forEach((phone) => {
        it(`should reject invalid prefix: ${phone}`, () => {
          const result = customerPhoneSchema.safeParse(phone);
          expect(result.success).toBe(false);
        });
      });
    });

    describe("Phone Length Boundary Violations", () => {
      const lengthViolations = [
        { val: "", desc: "empty string" },
        { val: "08", desc: "just prefix 08" },
        { val: "628", desc: "just prefix 628" },
        { val: "081234567", desc: "9 digits (1 digit short of min 10 for 08)" },
        { val: "6281234567", desc: "10 digits (1 digit short of min 11 for 628)" },
        { val: "0812345678901234", desc: "16 digits (1 digit over max 15 for 08)" },
        { val: "62812345678901234", desc: "17 digits (1 digit over max 16 for 628)" },
      ];

      lengthViolations.forEach(({ val, desc }) => {
        it(`should reject length violation: ${desc} ("${val}")`, () => {
          const result = customerPhoneSchema.safeParse(val);
          expect(result.success).toBe(false);
        });
      });
    });

    describe("Phone Formatting & Delimiters (Must be rejected in raw schema)", () => {
      const formattedPhones = [
        "0812-3456-7890",
        "0812 3456 7890",
        "(0812) 34567890",
        "0812.3456.7890",
        " 081234567890",
        "081234567890 ",
        "0812\t34567890",
      ];

      formattedPhones.forEach((phone) => {
        it(`should reject formatted phone with delimiters: "${phone}"`, () => {
          const result = customerPhoneSchema.safeParse(phone);
          expect(result.success).toBe(false);
        });
      });
    });

    describe("Non-Numeric, Injected, & Malicious Strings", () => {
      const maliciousInputs = [
        "08123456ABCD",
        "08123456789\0",
        "08123456789\n",
        "08123456789\r",
        "08123456789' OR '1'='1",
        "<script>alert(1)</script>",
        "08123456789e10",
        "0812345678.9",
        "08123456789🧺",
      ];

      maliciousInputs.forEach((input) => {
        it(`should reject malicious/corrupt input: "${input}"`, () => {
          const result = customerPhoneSchema.safeParse(input);
          expect(result.success).toBe(false);
        });
      });
    });

    describe("Non-String Types", () => {
      const nonStringInputs = [
        81234567890,
        null,
        undefined,
        true,
        false,
        {},
        [],
        Symbol("phone"),
      ];

      nonStringInputs.forEach((val) => {
        it(`should reject non-string type: ${String(val)}`, () => {
          const result = customerPhoneSchema.safeParse(val);
          expect(result.success).toBe(false);
        });
      });
    });
  });

  // =========================================================================
  // 2. Positive Weight & Order Item Schema Adversarial Tests
  // =========================================================================
  describe("positiveWeightSchema - Adversarial Inputs", () => {
    describe("Valid Decimal Weights", () => {
      const validWeights = [0.001, 0.1, 0.5, 1, 2.75, 10.25, 999.99];
      validWeights.forEach((w) => {
        it(`should accept positive weight: ${w}`, () => {
          const result = positiveWeightSchema.safeParse(w);
          expect(result.success).toBe(true);
        });
      });
    });

    describe("Zero and Negative Values (Boundary & Adversarial)", () => {
      const invalidWeights = [
        0,
        -0,
        -0.0001,
        -0.1,
        -1,
        -2.5,
        -100,
        -99999,
        -Infinity,
      ];

      invalidWeights.forEach((w) => {
        it(`should reject zero or negative weight: ${w}`, () => {
          const result = positiveWeightSchema.safeParse(w);
          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.error.issues[0].message).toMatch(/lebih dari 0|positive|number/i);
          }
        });
      });
    });

    describe("Non-Numeric, NaN, & Type Incoercion", () => {
      const nonNumerics = [
        NaN,
        "3.5",
        "0",
        "-1",
        "abc",
        "",
        " ",
        null,
        undefined,
        true,
        false,
        {},
        [],
      ];

      nonNumerics.forEach((val) => {
        it(`should reject non-numeric value: ${String(val)}`, () => {
          const result = positiveWeightSchema.safeParse(val);
          expect(result.success).toBe(false);
        });
      });
    });
  });

  describe("createOrderItemSchema - Adversarial Inputs", () => {
    it("should accept valid order item with decimal weight and notes", () => {
      const result = createOrderItemSchema.safeParse({
        serviceId: validServiceId,
        quantity: 3.45,
        notes: "Gunakan deterjen bayi",
      });
      expect(result.success).toBe(true);
    });

    it("should reject missing serviceId", () => {
      const result = createOrderItemSchema.safeParse({
        quantity: 3.45,
      });
      expect(result.success).toBe(false);
    });

    it("should reject invalid UUID serviceId", () => {
      const invalidUuids = [
        "",
        "not-a-uuid",
        "12345",
        "018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f6", // too short (35 chars)
        "018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f600", // too long (37 chars)
        "018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f6g", // invalid hex 'g'
      ];

      invalidUuids.forEach((id) => {
        const result = createOrderItemSchema.safeParse({
          serviceId: id,
          quantity: 2.5,
        });
        expect(result.success).toBe(false);
      });
    });

    it("should reject missing quantity", () => {
      const result = createOrderItemSchema.safeParse({
        serviceId: validServiceId,
      });
      expect(result.success).toBe(false);
    });

    it("should reject non-string notes", () => {
      const result = createOrderItemSchema.safeParse({
        serviceId: validServiceId,
        quantity: 2.5,
        notes: 12345,
      });
      expect(result.success).toBe(false);
    });
  });

  // =========================================================================
  // 3. createOrderSchema Adversarial Tests
  // =========================================================================
  describe("createOrderSchema - Adversarial Inputs", () => {
    const validBaseOrder = {
      outletId: validOutletId,
      customerName: "Rudi Hartono",
      customerPhone: "081234567890",
      customerAddress: "Jl. Jenderal Sudirman 10",
      items: [
        {
          serviceId: validServiceId,
          quantity: 4.5,
        },
      ],
      paymentMethod: "CASH" as const,
      paidAmount: 31500,
    };

    describe("Missing Required Fields", () => {
      const requiredFields = [
        "outletId",
        "customerName",
        "customerPhone",
        "items",
        "paymentMethod",
      ] as const;

      requiredFields.forEach((field) => {
        it(`should reject order missing required field: ${field}`, () => {
          const order = { ...validBaseOrder };
          delete (order as Record<string, unknown>)[field];
          const result = createOrderSchema.safeParse(order);
          expect(result.success).toBe(false);
        });
      });
    });

    describe("Customer Name Validations", () => {
      it("should reject empty customer name", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          customerName: "",
        });
        expect(result.success).toBe(false);
      });

      it("should reject single-character customer name", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          customerName: "A",
        });
        expect(result.success).toBe(false);
      });

      it("should accept 2-character customer name (boundary)", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          customerName: "Al",
        });
        expect(result.success).toBe(true);
      });

      it("should accept customer name with Indonesian titles and punctuation", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          customerName: "Dra. Hj. Siti Nurjanah, M.Pd.",
        });
        expect(result.success).toBe(true);
      });
    });

    describe("Items Array Boundary & Poisoned Entries", () => {
      it("should reject empty items array", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          items: [],
        });
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0].message).toMatch(/Minimal pilih 1 layanan/i);
        }
      });

      it("should reject items containing an invalid item entry", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          items: [
            {
              serviceId: validServiceId,
              quantity: 2.0,
            },
            {
              serviceId: "invalid-uuid",
              quantity: -1.0, // negative weight
            },
          ],
        });
        expect(result.success).toBe(false);
      });

      it("should reject non-array items field", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          items: { serviceId: validServiceId, quantity: 2.0 },
        });
        expect(result.success).toBe(false);
      });
    });

    describe("Payment Method Enum Adversarial Values", () => {
      const invalidPaymentMethods = [
        "TRANSFER", // Allowed in DB payments table, but NOT in createOrderSchema (POS initial checkout)
        "DEBIT",
        "CREDIT_CARD",
        "PAYPAL",
        "GOPAY",
        "cash", // lowercase
        "qris", // lowercase
        "unpaid", // lowercase
        "CASH ", // trailing whitespace
        "",
        null,
      ];

      invalidPaymentMethods.forEach((method) => {
        it(`should reject unsupported or malformed paymentMethod: "${method}"`, () => {
          const result = createOrderSchema.safeParse({
            ...validBaseOrder,
            paymentMethod: method,
          });
          expect(result.success).toBe(false);
        });
      });

      it("should accept valid payment methods: CASH, QRIS, UNPAID", () => {
        (["CASH", "QRIS", "UNPAID"] as const).forEach((m) => {
          const result = createOrderSchema.safeParse({
            ...validBaseOrder,
            paymentMethod: m,
          });
          expect(result.success).toBe(true);
        });
      });
    });

    describe("Paid Amount Adversarial Values", () => {
      it("should accept 0 paidAmount", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          paidAmount: 0,
        });
        expect(result.success).toBe(true);
      });

      it("should default paidAmount to 0 when omitted", () => {
        const { paidAmount, ...withoutPaid } = validBaseOrder;
        const result = createOrderSchema.safeParse(withoutPaid);
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.paidAmount).toBe(0);
        }
      });

      it("should reject negative paidAmount (-1)", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          paidAmount: -1,
        });
        expect(result.success).toBe(false);
      });

      it("should reject negative decimal paidAmount (-0.01)", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          paidAmount: -0.01,
        });
        expect(result.success).toBe(false);
      });

      it("should reject string paidAmount", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          paidAmount: "31500",
        });
        expect(result.success).toBe(false);
      });

      it("should reject NaN paidAmount", () => {
        const result = createOrderSchema.safeParse({
          ...validBaseOrder,
          paidAmount: NaN,
        });
        expect(result.success).toBe(false);
      });
    });
  });

  // =========================================================================
  // 4. updateOrderStatusSchema Adversarial Tests
  // =========================================================================
  describe("updateOrderStatusSchema - Adversarial Inputs", () => {
    describe("Valid Status Enums", () => {
      const validStatuses = [
        "RECEIVED",
        "WASHING",
        "DRYING",
        "IRONING",
        "PACKED",
        "READY_TO_PICKUP",
        "COMPLETED",
        "VOID",
      ] as const;

      validStatuses.forEach((status) => {
        it(`should accept valid enum status: ${status}`, () => {
          const result = updateOrderStatusSchema.safeParse({ toStatus: status });
          expect(result.success).toBe(true);
        });
      });
    });

    describe("Illegal Status Values (Adversarial)", () => {
      const illegalStatuses = [
        "CANCELLED",
        "DELETED",
        "PENDING",
        "FINISHED",
        "DONE",
        "IN_PROGRESS",
        "PICKED_UP",
        "DELIVERED",
        "received", // Lowercase
        "washing", // Lowercase
        "COMPLETED ", // Trailing space
        " READY_TO_PICKUP", // Leading space
        "INVALID_STATUS",
        "",
        null,
        undefined,
        123,
      ];

      illegalStatuses.forEach((status) => {
        it(`should reject illegal status value: ${String(status)}`, () => {
          const result = updateOrderStatusSchema.safeParse({ toStatus: status });
          expect(result.success).toBe(false);
        });
      });
    });

    describe("Optional Metadata Fields", () => {
      it("should accept valid rackLocation", () => {
        const result = updateOrderStatusSchema.safeParse({
          toStatus: "READY_TO_PICKUP",
          rackLocation: "Rak C-05",
        });
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.rackLocation).toBe("Rak C-05");
        }
      });

      it("should accept valid voidReason", () => {
        const result = updateOrderStatusSchema.safeParse({
          toStatus: "VOID",
          voidReason: "Salah timbang dan salah layanan",
        });
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.voidReason).toBe("Salah timbang dan salah layanan");
        }
      });

      it("should reject non-string rackLocation", () => {
        const result = updateOrderStatusSchema.safeParse({
          toStatus: "READY_TO_PICKUP",
          rackLocation: 104,
        });
        expect(result.success).toBe(false);
      });

      it("should reject non-string voidReason", () => {
        const result = updateOrderStatusSchema.safeParse({
          toStatus: "VOID",
          voidReason: false,
        });
        expect(result.success).toBe(false);
      });
    });
  });
});
