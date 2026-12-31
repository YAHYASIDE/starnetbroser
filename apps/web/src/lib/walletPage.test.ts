import { describe, expect, it } from "vitest";
import { isMyNumber, readWalletPage, sedadOutOfOrder } from "./walletPage";

// The shapes of his Dec 31 2026 pictures; every number is invented. The same cases as the native ReceiptReadTest.java.
const NOW = Date.parse("2026-12-30T18:00:00");
const read = (...rows: string[]) => readWalletPage(rows, NOW);
const ACCOUNT = "00099009992100000074199";

describe("🟢 Bankily", () => {
  it.each([
    [["!all Ji", "22000001 : l", "MRU 9370", ":", "1426122317543440001", "26-12-23 : 9l", "17:54:37"]],
    [["النقل ناجح!", "المستفيد: 22000001 المبلغ المرسل:", "MRU 9370", "معرف المعاملة :", "1426122317543440001", "التاريخ والوقت : 26-12-23", "17:54:37"]],
    [["المستفيد: 22000001 المبلغ المرسل: 9370", "MRU", "معرف المعاملة : 1426122317543440001", "التاريخ والوقت : 26-12-23 17:54:37"]],
    [["9370 : Jl 22000001 :l", "MRU", "1426122317543440001 : l", "17:54:37 26-12-23 : l"]],
    [["9370 :22000001", "1426122317543440001", "26-12-23 17:54:37"]],
    [["0:54", "22000001", "370", "22000001", "MRU 9370", "1426122317543440001", "26-12-23", "17:54:37"]],
  ])("the Arabic window %#", (rows) => {
    expect(read(...rows)).toEqual({ bank: "bankily", ref: "1426122317543440001", amount: 9370, unit: "MRU", at: "2026-12-23T17:54", to: "22000001" });
  });

  it("to a bank account", () => {
    expect(read(`${ACCOUNT} :l`, "MRU 20000", "0926123012325140001", "26-12-30 12:32:51")).toMatchObject({ to: ACCOUNT, amount: 20000, ref: "0926123012325140001" });
    expect(isMyNumber(ACCOUNT, ["10000007"])).toBe(true);
    expect(isMyNumber(ACCOUNT, ["22000001"])).toBe(false);
    expect(isMyNumber("22222000001", ["22000001"])).toBe(true);
  });

  it("the bank's SMS: the number cut over two rows", () => {
    expect(read("Bankily", "54600.0 MRU :", "22000001 :", "ID : 052612301120051", "2345")).toEqual({ bank: "bankily", ref: "0526123011200512345", amount: 54600, unit: "MRU", to: "22000001" });
  });

  it("«Notifications»: each operation alone, the cut one left", () => {
    const page = read(
      "19,2", "Notifications", "Transfert d'argent  30-12-26", "Montant : 2000 MRU", "Beneficiaire : DEMO UN", "DEUX,33000009", "0426123018485570001",
      "Transfert d'argent  30-12-26", "Montant : 500 MRU", "Expediteur : Demo Trois", "Quatre,44000009", "0526123018331650002", "Transfert d'argent  29-12-26", "Montant : 4000 MRU",
    )!;
    expect(page.ops).toEqual([
      { bank: "bankily", ref: "0426123018485570001", amount: 2000, unit: "MRU", at: "2026-12-30", to: "33000009" },
      { bank: "bankily", ref: "0526123018331650002", amount: 500, unit: "MRU", at: "2026-12-30", from: "44000009", in: true },
    ]);
  });

  it("«Comptes»: fees and taxes are not the transfer, the balance is not an amount", () => {
    const page = read(
      "Comptes", ACCOUNT, "Solde", "90 324.61 MRU",
      "BKL-Frais sur Opération  Dr 4.31 MRU", "22000001 33000009  30-12-26 18:49:00", "Trs id: 0426123018485570001",
      "BKL-Tranfsert Argent Client  Dr 2 000 MRU", "22000001 33000009  30-12-26 18:48:59", "Trs id: 0426123018485570001",
      "BKL-Tranfsert Argent Client  Cr 500 MRU", "44000009 22000001  30-12-26 18:33:17", "Trs id: 0526123018331650002",
      "BKL-Recharge Téléphonique  Dr 1 000 MRU", "22000001  30-12-26 18:16:59", "Trs id: 0626123018165890003",
    )!;
    expect(page.ops!.map((o) => [o.amount, o.from, o.to, o.credit])).toEqual([[2000, "22000001", "33000009", undefined], [500, "44000009", "22000001", undefined], [1000, "22000001", undefined, true]]);
    expect(page.ops!.map((o) => o.in ?? false)).toEqual([false, true, false]);
  });

  it("another page is not touched", () => {
    expect(read("Orange Money", "Montant 67 500 FCFA", "Référence PP261230.1120.A00001")).toBeNull();
    expect(read("كم الثمن؟ 12000 MRU", "22000001")).toBeNull();
  });
});

describe("🟣 Sedad", () => {
  it.each([
    [["2,7 K/s  00:46", "SEDAD BANK", "4.320,00", "Demo Nom", "22000001  :", "20:09:50 25-12-2026", "TRO7OOOOOO271"]],
    [["ENVOI Vous avez envoyé 4320.0 MRU à Demo…", "SEDAD BANK", "Vous avez envoyé 4.320,00 MRU", "à Demo Nom", "Numéro de téléphone  22000001", "Date de paiement  25-12-2026 20:09:50", "ID de la transaction  TR07000000271"]],
  ])("its receipt %#", (rows) => {
    expect(read(...rows)).toEqual({ bank: "sedad", ref: "TR07000000271", amount: 4320, unit: "MRU", at: "2026-12-25T20:09", to: "22000001" });
  });

  it("its notification has no number; its numbers grow with the time", () => {
    expect(read("Sedad", "ENVOI", "22000001 agil 20000.0", "(BANKILY)")).toEqual({ bank: "sedad", amount: 20000, unit: "MRU", to: "22000001" });
    const a = { ref: "TR07000000100", at: "2026-12-25T20:09" };
    expect(sedadOutOfOrder(a, { ref: "TR07000000900", at: "2026-12-14T18:54" })).toBe(true);
    expect(sedadOutOfOrder(a, { ref: "TR07000000050", at: "2026-12-14T18:54" })).toBe(false);
    expect(sedadOutOfOrder(a, { ref: "TR07000000900", at: "2026-12-25T19:00" })).toBe(false);
  });
});
