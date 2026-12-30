import test from "node:test";
import assert from "node:assert/strict";

const { donationService } = await import("../src/services/donationService.js");

test("donation service uses the public account/submission and authenticated donor-history endpoints", async () => {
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
        return { success: true, data: url.endsWith("/public/bank-account")
          ? { bankAccount: { id: "bank-id", updatedAt: "2027-01-01T00:00:00.000Z" } }
          : { donation: { id: "donation-id" }, donations: [] } };
      }
    };
  };
  try {
    const bank = await donationService.publicBankAccount();
    assert.equal(bank.bankAccount.id, "bank-id");
    const requestBody = {
      paymentMethod: "BANK_TRANSFER",
      bankAccountId: bank.bankAccount.id,
      bankAccountUpdatedAt: bank.bankAccount.updatedAt,
      amountPaise: 10000,
      transactionReference: "BANK_TEST_0001"
    };
    await donationService.publicSubmit(requestBody);
    await donationService.mine({ page: 1, limit: 20 });
    const pdf = await donationService.downloadReceipt("donation-id");
    assert.equal(await pdf.text(), "%PDF-1.4");
    assert.equal(calls[0].url.endsWith("/donations/public/bank-account"), true);
    assert.equal(calls[1].url.endsWith("/donations/public"), true);
    assert.deepEqual(JSON.parse(calls[1].options.body), requestBody);
    assert.equal(calls[2].url.includes("/donations/mine?page=1&limit=20"), true);
    assert.equal(calls[3].options.credentials, "include");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
