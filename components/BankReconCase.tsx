"use client";
// Adjusted Cash Book + Bank Reconciliation Statement section for
// narrative case documents (practice problems, prose statements).
// Fields are filled from an uploaded document by
// lib/bank-reconciliation.ts and stay editable; the calculation is
// deterministic and shows its workings. A difference is reported
// honestly, never forced to match.
import { useEffect, useState } from "react";
import { Field, Num, Result, Note, btnCls, inputCls, fmt } from "./ui";
import { parseLooseNumber } from "../lib/extract-values";
import {
  computeBankReconciliation,
  type BankReconCase,
  type BankReconResult,
} from "../lib/bank-reconciliation";

export type BankReconCaseInput = { data: BankReconCase; nonce: number } | null;

const str = (n: number | undefined) => (n === undefined ? "" : String(n));

export default function BankReconCaseSection({ input }: { input: BankReconCaseInput }) {
  const [cashBook, setCashBook] = useState("");
  const [bankStatement, setBankStatement] = useState("");
  const [deposits, setDeposits] = useState("");
  const [outstanding, setOutstanding] = useState("");
  const [collection, setCollection] = useState("");
  const [interest, setInterest] = useState("");
  const [nsf, setNsf] = useState("");
  const [nsfFee, setNsfFee] = useState("");
  const [charges, setCharges] = useState("");
  const [standingOrder, setStandingOrder] = useState("");
  const [errorCorrect, setErrorCorrect] = useState("");
  const [errorRecorded, setErrorRecorded] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<BankReconResult | null>(null);

  const buildCase = (): BankReconCase => ({
    cashBookBalance: parseLooseNumber(cashBook) ?? undefined,
    bankStatementBalance: parseLooseNumber(bankStatement) ?? undefined,
    depositsInTransit: parseLooseNumber(deposits) ?? undefined,
    outstandingCheques: outstanding
      .split(/[,;\n]/)
      .map((part) => {
        const m = part.trim().match(/(?:#\s*(\d+)\s*[:\-]?\s*)?(.+)$/);
        const amount = m ? parseLooseNumber(m[2]) : null;
        return amount === null ? null : { ref: m?.[1], amount };
      })
      .filter((c): c is { ref: string | undefined; amount: number } => c !== null),
    directCollection: parseLooseNumber(collection) ?? undefined,
    collectionInterest: parseLooseNumber(interest) ?? undefined,
    nsfCheque: parseLooseNumber(nsf) ?? undefined,
    nsfFee: parseLooseNumber(nsfFee) ?? undefined,
    bankCharges: parseLooseNumber(charges) ?? undefined,
    standingOrder: parseLooseNumber(standingOrder) ?? undefined,
    recordingError:
      parseLooseNumber(errorCorrect) !== null && parseLooseNumber(errorRecorded) !== null
        ? { correct: parseLooseNumber(errorCorrect) as number, recorded: parseLooseNumber(errorRecorded) as number }
        : undefined,
    found: [],
  });

  useEffect(() => {
    if (!input) return;
    const c = input.data;
    setCashBook(str(c.cashBookBalance));
    setBankStatement(str(c.bankStatementBalance));
    setDeposits(str(c.depositsInTransit));
    setOutstanding(
      c.outstandingCheques.map((ch) => `${ch.ref ? `#${ch.ref}: ` : ""}${ch.amount}`).join(", "),
    );
    setCollection(str(c.directCollection));
    setInterest(str(c.collectionInterest));
    setNsf(str(c.nsfCheque));
    setNsfFee(str(c.nsfFee));
    setCharges(str(c.bankCharges));
    setStandingOrder(str(c.standingOrder));
    setErrorCorrect(str(c.recordingError?.correct));
    setErrorRecorded(str(c.recordingError?.recorded));
    setNotice(
      `Read from your document: ${c.found.join(", ")}. Check the fields below against the document, then the adjusted balances are calculated for you.`,
    );
    setResult(computeBankReconciliation(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input?.nonce]);

  const workings = (title: string, rows: { label: string; amount: number }[], total: number | null, totalLabel: string) => (
    <div className="overflow-x-auto">
      <h4 className="text-sm font-semibold">{title}</h4>
      <table className="mt-1 w-full text-sm">
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-200">
              <td className="py-1 pr-4">{r.label}</td>
              <td className="py-1 text-right tabular-nums">{fmt(r.amount)}</td>
            </tr>
          ))}
          {total !== null && (
            <tr className="font-bold">
              <td className="py-1 pr-4">{totalLabel}</td>
              <td className="py-1 text-right tabular-nums">{fmt(total)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <h3 className="text-base font-bold">Adjusted Cash Book &amp; Bank Reconciliation Statement</h3>
      <p className="mt-1 text-sm text-slate-600">
        For case documents and statements with reconciling items. Upload the document above and
        these fields fill themselves, or type the figures manually.
      </p>
      {notice && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Num label="Cash Book balance (unadjusted)" value={cashBook} onChange={setCashBook} />
        <Num label="Bank Statement balance (unadjusted)" value={bankStatement} onChange={setBankStatement} />
        <Num label="Deposits in transit" value={deposits} onChange={setDeposits} />
        <Field label="Outstanding cheques (e.g. #412: 1120, #418: 2340)">
          <input className={inputCls} value={outstanding} onChange={(e) => setOutstanding(e.target.value)} placeholder="#412: 1120, #418: 2340" />
        </Field>
        <Num label="Direct collection by bank" value={collection} onChange={setCollection} />
        <Num label="Interest collected by bank" value={interest} onChange={setInterest} />
        <Num label="Dishonoured (NSF) cheque" value={nsf} onChange={setNsf} />
        <Num label="Cheque return fee" value={nsfFee} onChange={setNsfFee} />
        <Num label="Bank service charges" value={charges} onChange={setCharges} />
        <Num label="Standing order payment" value={standingOrder} onChange={setStandingOrder} />
        <Num label="Recording error — correct amount" value={errorCorrect} onChange={setErrorCorrect} />
        <Num label="Recording error — recorded amount" value={errorRecorded} onChange={setErrorRecorded} />
      </div>
      <button type="button" className={`${btnCls} mt-4`} onClick={() => setResult(computeBankReconciliation(buildCase()))}>
        Calculate adjusted balances
      </button>
      {result && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {result.adjustedCashBook !== null && (
              <Result label="Adjusted Cash Book (true cash balance)" value={fmt(result.adjustedCashBook)} />
            )}
            {result.adjustedBankStatement !== null && (
              <Result label="Adjusted Bank Statement balance" value={fmt(result.adjustedBankStatement)} />
            )}
          </div>
          {result.difference !== null &&
            (result.matches ? (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
                Reconciled — both adjusted balances match.
              </p>
            ) : (
              <Note>
                The adjusted balances differ by {fmt(Math.abs(result.difference))}. The document
                does not reconcile with these items — check the figures against the document
                instead of forcing a match.
              </Note>
            ))}
          <div className="grid gap-4 lg:grid-cols-2">
            {workings("Adjusted Cash Book", result.cashBookWorkings, result.adjustedCashBook, "Adjusted Cash Book balance")}
            {workings("Bank Reconciliation Statement", result.bankWorkings, result.adjustedBankStatement, "Adjusted balance as per Cash Book")}
          </div>
        </div>
      )}
    </div>
  );
}
