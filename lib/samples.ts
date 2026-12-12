// LedgerCore AI — sample documents so a new user can try any tool
// instantly. Clearly labelled SAMPLE data (fictional company), fed
// through the exact same extraction path as an uploaded file.

export type SampleKind = "finance" | "accounting" | "economics";

export const SAMPLES: Record<SampleKind, { fileName: string; text: string }> = {
  finance: {
    fileName: "SAMPLE-finance-statement.txt",
    text: [
      "SAMPLE DATA — fictional company for trying LedgerCore AI",
      "Apex Traders (Pvt) Ltd — Financial Summary, year ended 30 June 2026",
      "Total Revenue: Rs 12,500,000",
      "Cost of Goods Sold: Rs 7,500,000",
      "Operating Expenses: Rs 2,000,000",
      "Net Income: Rs 2,400,000",
      "Total Assets: Rs 18,000,000",
      "Total Liabilities: Rs 7,200,000",
      "Total Equity: Rs 10,800,000",
      "Current Assets: Rs 6,400,000",
      "Current Liabilities: Rs 3,200,000",
      "Inventory: Rs 1,800,000",
      "Cash: Rs 950,000",
      "Total Debt: Rs 4,000,000",
      "Interest Expense: Rs 480,000",
      "EBIT: Rs 3,480,000",
      "Receivables: Rs 2,100,000",
      "Credit Sales: Rs 9,000,000",
      "Prior-period Revenue: Rs 10,000,000",
      "Prior-period Net Income: Rs 1,800,000",
      "Monthly revenue history: 820000, 860000, 910000, 940000, 990000, 1040000, 1080000, 1120000, 1150000, 1190000, 1220000, 1250000",
      "Cash in: 12500000",
      "Cash out: 9800000",
    ].join("\n"),
  },
  accounting: {
    fileName: "SAMPLE-bank-reconciliation.txt",
    text: [
      "SAMPLE DATA — fictional company for trying LedgerCore AI",
      "Bank Reconciliation Statement — Crescent Trading Co.",
      "On October 31, 2026, the company's Cash Book (bank column) showed a debit balance of $14,850.00, whereas the Bank Statement received for the month ended October 31, 2026, reflected a credit balance of $15,820.00.",
      "1. Deposits in Transit: Cash and customer cheques totaling $3,450.00 were deposited into the night depository on October 30, 2026, but did not appear on the October Bank Statement.",
      "2. Outstanding Cheques: Cheque #412 for $1,120.00, Cheque #418 for $2,340.00, and Cheque #421 for $890.00 had not yet been presented to the bank for payment by October 31.",
      "3. Direct Customer Collection: The bank collected a note receivable of $2,200.00 plus $80.00 interest directly from a customer on October 28, 2026. No entry has been recorded in the Cash Book.",
      "4. Dishonoured (NSF) Cheque: A cheque for $1,450.00 received from a customer was returned by the bank marked Insufficient Funds along with a $25.00 return processing fee.",
      "5. Bank Service Charges & Standing Order: The bank debited the account for monthly account maintenance fees of $45.00 and processed an authorized standing order payment of $600.00 for commercial insurance. Neither item was entered in the Cash Book.",
      "6. Bookkeeping Recording Error: Cheque #409, written for $540.00 to settle an account payable, cleared the bank for the correct amount of $540.00, but was erroneously recorded in the Cash Book as $450.00.",
      "Total Revenue: Rs 8,400,000",
      "Operating Expenses: Rs 3,100,000",
      "Total Assets: Rs 11,600,000",
      "Total Liabilities: Rs 4,900,000",
      "Total Equity: Rs 6,700,000",
      "Taxable Income: Rs 2,850,000",
    ].join("\n"),
  },
  economics: {
    fileName: "SAMPLE-economics-data.txt",
    text: [
      "SAMPLE DATA — fictional figures for trying LedgerCore AI",
      "Quarterly GDP growth observations (percent): 2.1, 2.4, 2.8, 3.0, 3.2, 2.9, 3.4, 3.6, 3.1, 3.8, 4.0, 3.7",
      "Inflation rate observations (percent): 8.2, 7.9, 7.5, 7.1, 6.8, 6.5, 6.2, 5.9, 5.6, 5.4, 5.1, 4.9",
      "Price: 500",
      "Quantity demanded: 1200",
      "New price: 550",
      "New quantity demanded: 1080",
      "Fixed costs: Rs 1,200,000",
      "Variable cost per unit: Rs 350",
      "Selling price per unit: Rs 500",
      "Nominal GDP: Rs 450,000,000",
      "Real GDP: Rs 390,000,000",
      "Population: 2,400,000",
    ].join("\n"),
  },
};
