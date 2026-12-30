import test from "node:test";
import assert from "node:assert/strict";

const { donationService } = await import("../src/services/donationService.js");

test("public settings reads have no side effects and explicit donation service calls retain their endpoint", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/receipt.pdf")) {
      return { ok: true, blob: async () => new Blob(["%PDF-1.4"]) };
    }
    return {
      ok: true,
      async json() {
        if (url.endsWith("/public/bank-account")) {
          return { success: true, data: { bankAccount: { id: "bank-id", updatedAt: "2027-01-01T00:00:00.000Z" } } };
        }
        if (url.endsWith("/public/upi-settings")) {
          return { success: true, data: { upiSettings: { upiId: "committee@upi", payeeName: "Puja Committee" } } };
        }
        return { success: true, data: { donation: { id: "donation-id" }, donations: [] } };
      }
    };
  };
  try {
    const bank = await donationService.publicBankAccount();
    assert.equal(bank.bankAccount.id, "bank-id");
    const upiSettings = await donationService.publicUpiSettings();
    assert.equal(upiSettings.upiSettings.upiId, "committee@upi");
    assert.equal(calls.length, 2);
    const requestBody = {
      paymentMethod: "UPI",
      amountPaise: 10000,
      transactionReference: "UPI_TEST_0001"
    };
    await donationService.publicSubmit(requestBody);
    await donationService.mine({ page: 1, limit: 20 });
    const pdf = await donationService.downloadReceipt("donation-id");
    assert.equal(await pdf.text(), "%PDF-1.4");
    assert.equal(calls[0].url.endsWith("/donations/public/bank-account"), true);
    assert.equal(calls[2].url.endsWith("/donations/public"), true);
    assert.deepEqual(JSON.parse(calls[2].options.body), requestBody);
    assert.equal(calls[3].url.includes("/donations/mine?page=1&limit=20"), true);
    assert.equal(calls[4].options.credentials, "include");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Admin UPI settings methods use the protected settings endpoints", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, async json() { return { success: true, data: { upiSettings: [] } }; } };
  };
  try {
    await donationService.upiSettings();
    await donationService.createUpiSettings({ upiId: "committee@upi", payeeName: "Puja Committee" });
    await donationService.updateUpiSettings("settings-id", { payeeName: "Updated Committee" });
    await donationService.activateUpiSettings("settings-id");
    await donationService.deactivateUpiSettings("settings-id");
    assert.deepEqual(calls.map((call) => call.options.method || "GET"), ["GET", "POST", "PATCH", "POST", "POST"]);
    assert.deepEqual(calls.map((call) => new URL(call.url).pathname), [
      "/api/v1/donations/upi-settings",
      "/api/v1/donations/upi-settings",
      "/api/v1/donations/upi-settings/settings-id",
      "/api/v1/donations/upi-settings/settings-id/activate",
      "/api/v1/donations/upi-settings/settings-id/deactivate"
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
