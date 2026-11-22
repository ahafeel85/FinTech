import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { paiseToRupees, rupeesToPaise } from '../lib/calculations/finance.ts';
import type { TransactionType } from '../lib/types.ts';

// Strictly block messages containing OTPs, PINs, or login secrets before any storage or AI calls
const SENSITIVE_SECRET_PATTERNS: RegExp[] = [
  /\botp\b/i,
  /one[\s-]?time[\s-]?password/i,
  /verification\s+code/i,
  /\bupi\s*pin\b/i,
  /\bmpin\b/i,
  /\batm\s*pin\b/i,
  /\bcvv\b/i,
  /\bpassword\b/i,
  /do\s+not\s+share\s+this\s+code/i,
];

export function containsSensitiveSecret(text: string): boolean {
  return SENSITIVE_SECRET_PATTERNS.some((pattern) => pattern.test(text));
}

export function normalizeMerchantName(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9\s.&'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function buildTransactionFingerprint(input: {
  transactionDate: string;
  transactionType: TransactionType;
  amount: number;
  merchant: string;
  externalRefId?: string | null;
}): string {
  const normalizedRef = input.externalRefId?.trim().toUpperCase();
  const coreMerchant = normalizeMerchantName(input.merchant).toLowerCase().slice(0, 24);
  const amountPaise = rupeesToPaise(input.amount);

  // If external bank/UPI ref ID is available, combine with amount + type for strong cross-channel dedup
  const basis = normalizedRef
    ? `REF|${normalizedRef}|${input.transactionType}|${amountPaise}`
    : `TX|${input.transactionDate}|${input.transactionType}|${amountPaise}|${coreMerchant}`;

  return crypto.createHash('sha256').update(basis).digest('hex');
}

export function findDuplicateMatch(
  db: DatabaseSync,
  userId: string,
  candidate: {
    transactionDate: string;
    transactionType: TransactionType;
    amount: number;
    merchant: string;
    externalRefId?: string | null;
    fingerprint: string;
  }
): { status: 'unique' | 'exact_duplicate' | 'possible_duplicate'; duplicateOfTxId: string | null } {
  const exactByFingerprint = db
    .prepare('SELECT id FROM transactions WHERE user_id = ? AND fingerprint = ?')
    .get(userId, candidate.fingerprint) as { id: string } | undefined;

  if (exactByFingerprint) {
    return { status: 'exact_duplicate', duplicateOfTxId: exactByFingerprint.id };
  }

  if (candidate.externalRefId) {
    const exactByRef = db
      .prepare(
        'SELECT id FROM transactions WHERE user_id = ? AND UPPER(external_ref_id) = UPPER(?)'
      )
      .get(userId, candidate.externalRefId.trim()) as { id: string } | undefined;
    if (exactByRef) {
      return { status: 'exact_duplicate', duplicateOfTxId: exactByRef.id };
    }
  }

  // Fuzzy cross-channel check: same amount + type within +/- 1 day -> possible duplicate for review
  const amountPaise = rupeesToPaise(candidate.amount);
  const candidateDate = new Date(`${candidate.transactionDate}T00:00:00Z`);
  const prevDay = new Date(candidateDate.getTime() - 86_400_000).toISOString().slice(0, 10);
  const nextDay = new Date(candidateDate.getTime() + 86_400_000).toISOString().slice(0, 10);

  const nearby = db
    .prepare(
      `SELECT id, title, merchant, transaction_date FROM transactions
       WHERE user_id = ? AND transaction_type = ? AND amount_paise = ?
         AND transaction_date BETWEEN ? AND ?
       LIMIT 1`
    )
    .get(userId, candidate.transactionType, amountPaise, prevDay, nextDay) as
    | { id: string; title: string; merchant: string; transaction_date: string }
    | undefined;

  if (nearby) {
    const mA = normalizeMerchantName(candidate.merchant).toLowerCase();
    const mB = normalizeMerchantName(nearby.merchant || nearby.title).toLowerCase();
    if (mA === mB && nearby.transaction_date === candidate.transactionDate) {
      return { status: 'exact_duplicate', duplicateOfTxId: nearby.id };
    }
    return { status: 'possible_duplicate', duplicateOfTxId: nearby.id };
  }

  return { status: 'unique', duplicateOfTxId: null };
}

export interface ParsedAndroidTransaction {
  amount: number;
  transactionType: TransactionType;
  merchant: string;
  paymentMethod: string;
  transactionDate: string;
  externalRefId: string | null;
  title: string;
}

export function parseAndroidFinancialMessage(
  sender: string,
  messageText: string,
  receivedAt?: string
): ParsedAndroidTransaction | null {
  if (containsSensitiveSecret(messageText)) {
    throw new Error('SENSITIVE_MESSAGE_BLOCKED');
  }

  // Match INR / Rs. / ₹ amounts like Rs. 1,250.50 or INR 450 or ₹2,400
  const amountMatch = messageText.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i);
  if (!amountMatch) {
    return null;
  }

  const parsedAmount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return null;
  }

  const lower = messageText.toLowerCase();
  const isCredit =
    /\b(credited|received|refund|reversed|cashback|deposited)\b/i.test(lower) &&
    !/\b(debited|spent|paid|withdrawn|sent)\b/i.test(lower);
  const isDebit = /\b(debited|spent|paid|sent|withdrawn|purchase|charged)\b/i.test(lower);

  if (!isCredit && !isDebit) {
    return null;
  }

  const transactionType: TransactionType = isCredit ? 'income' : 'expense';

  let paymentMethod = 'Bank Transfer';
  if (/\bupi\b|vpa|gpay|phonepe|paytm/i.test(lower)) paymentMethod = 'UPI';
  else if (/\bcard\b|credit card|debit card|pos\b/i.test(lower)) paymentMethod = 'Card';
  else if (/\bneft\b|\bimps\b|\brtgs\b/i.test(lower)) paymentMethod = 'Bank Transfer';

  const refMatch = messageText.match(
    /(?:ref(?:\s*no)?|utr|rrn|txn(?:\s*id)?)[:.\s#-]*([a-z0-9]{6,24})/i
  );
  const externalRefId = refMatch ? refMatch[1].toUpperCase() : null;

  let merchant = 'Unknown Merchant';
  const merchantMatch =
    messageText.match(/(?:to|at|towards|from|info[:\s]+)\s+([a-z0-9@._&\-\s]{2,42}?)(?:\s+(?:on|ref|utr|upi|via|avl|bal|if\s+not)|\.|,|$)/i) ||
    messageText.match(/vpa\s+([a-z0-9._-]+@[a-z0-9]+)/i);

  if (merchantMatch?.[1]) {
    merchant = normalizeMerchantName(merchantMatch[1].replace(/@.*/, '')) || 'Merchant';
  } else {
    merchant = normalizeMerchantName(sender) || 'Bank Alert';
  }

  let transactionDate = new Date().toISOString().slice(0, 10);
  const dateMatch = messageText.match(/(\d{4}-\d{2}-\d{2})|(\d{2}[\/\-]\d{2}[\/\-]\d{2,4})/);
  if (dateMatch) {
    const parsedDate = normalizeFlexibleDate(dateMatch[0]);
    if (parsedDate) transactionDate = parsedDate;
  } else if (receivedAt && /^\d{4}-\d{2}-\d{2}/.test(receivedAt)) {
    transactionDate = receivedAt.slice(0, 10);
  }

  return {
    amount: Math.round(parsedAmount * 100) / 100,
    transactionType,
    merchant,
    paymentMethod,
    transactionDate,
    externalRefId,
    title: `${merchant} (${paymentMethod})`,
  };
}

export function normalizeFlexibleDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const iso = `${year}-${month}-${day}`;
    const dt = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) return iso;
  }
  return null;
}

export interface ParsedStatementRow {
  rowIndex: number;
  title: string;
  merchant: string;
  amount: number;
  transactionType: TransactionType;
  transactionDate: string;
  paymentMethod: string;
  externalRefId: string | null;
  ambiguous: boolean;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseCsvStatement(csvText: string): ParsedStatementRow[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV statement must include a header row and at least one transaction.');
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) => /date|txn/.test(h));
  const descIdx = headers.findIndex((h) => /desc|narration|particular|merchant|remark|title/.test(h));
  const debitIdx = headers.findIndex((h) => /debit|withdrawal|dr\b|spent/.test(h));
  const creditIdx = headers.findIndex((h) => /credit|deposit|cr\b/.test(h));
  const amountIdx = headers.findIndex((h) => /^amount|amt/.test(h));
  const typeIdx = headers.findIndex((h) => /^type|dr\/cr/.test(h));
  const refIdx = headers.findIndex((h) => /ref|utr|chq/.test(h));

  if (dateIdx === -1 || descIdx === -1 || (debitIdx === -1 && creditIdx === -1 && amountIdx === -1)) {
    throw new Error(
      'CSV columns not recognized. Include Date, Description/Narration, and Debit/Credit or Amount columns.'
    );
  }

  const parsed: ParsedStatementRow[] = [];

  for (let i = 1; i < Math.min(lines.length, 201); i++) {
    const cols = splitCsvLine(lines[i]);
    const rawDate = cols[dateIdx] || '';
    const date = normalizeFlexibleDate(rawDate);
    const rawDesc = cols[descIdx] || '';
    if (!date || !rawDesc) continue;
    if (containsSensitiveSecret(rawDesc)) continue;

    let amount = 0;
    let transactionType: TransactionType = 'expense';
    let ambiguous = false;

    if (debitIdx !== -1 || creditIdx !== -1) {
      const debitVal = Number((cols[debitIdx] || '').replace(/[₹,\s]/g, '')) || 0;
      const creditVal = Number((cols[creditIdx] || '').replace(/[₹,\s]/g, '')) || 0;
      if (debitVal > 0 && creditVal === 0) {
        amount = debitVal;
        transactionType = 'expense';
      } else if (creditVal > 0 && debitVal === 0) {
        amount = creditVal;
        transactionType = 'income';
      } else {
        continue;
      }
    } else if (amountIdx !== -1) {
      const rawAmt = Number((cols[amountIdx] || '').replace(/[₹,\s]/g, ''));
      if (!Number.isFinite(rawAmt) || rawAmt === 0) continue;
      amount = Math.abs(rawAmt);
      const rawType = typeIdx !== -1 ? (cols[typeIdx] || '').toLowerCase() : '';
      if (/cr|credit|income|deposit/.test(rawType) || rawAmt > 0 && /cr/.test(cols[amountIdx] || '')) {
        transactionType = 'income';
      } else if (/dr|debit|expense|withdrawal/.test(rawType) || rawAmt < 0) {
        transactionType = 'expense';
      } else {
        ambiguous = true;
      }
    }

    const externalRefId = refIdx !== -1 && cols[refIdx] ? cols[refIdx].slice(0, 48) : null;
    const lowerDesc = rawDesc.toLowerCase();
    let paymentMethod = 'Statement';
    if (/upi/i.test(lowerDesc)) paymentMethod = 'UPI';
    else if (/neft|imps|rtgs/i.test(lowerDesc)) paymentMethod = 'Bank Transfer';
    else if (/card|pos|ecom/i.test(lowerDesc)) paymentMethod = 'Card';

    const cleanMerchant = normalizeMerchantName(
      rawDesc.replace(/^(upi|imps|neft|pos|ach)[\/\-\s]+/i, '').split(/[\/|]/)[0] || rawDesc
    );

    parsed.push({
      rowIndex: i,
      title: rawDesc.slice(0, 110),
      merchant: cleanMerchant || 'Statement Entry',
      amount: Math.round(amount * 100) / 100,
      transactionType,
      transactionDate: date,
      paymentMethod,
      externalRefId,
      ambiguous,
    });
  }

  return parsed;
}

/**
 * Extracts text lines from a text-based PDF buffer or raw text fallback and parses dated transaction rows.
 */
export function parsePdfStatement(base64OrText: string): ParsedStatementRow[] {
  let rawText = base64OrText;
  if (/^[A-Za-z0-9+/=\s]+$/.test(base64OrText.slice(0, 200)) && base64OrText.length > 64) {
    try {
      const decoded = Buffer.from(base64OrText, 'base64').toString('latin1');
      if (decoded.startsWith('%PDF')) {
        // Extract parenthesized PDF literal text strings `(text)` cleanly
        const chunks: string[] = [];
        const regex = /\(([^()\\]{2,140})\)/g;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(decoded)) !== null) {
          chunks.push(match[1]);
        }
        rawText = chunks.join('\n');
      }
    } catch {
      // treat as text
    }
  }

  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: ParsedStatementRow[] = [];
  let rowIndex = 1;

  for (const line of lines) {
    const match = line.match(
      /^(\d{4}-\d{2}-\d{2}|\d{2}[\/\-]\d{2}[\/\-]\d{2,4})\s+(.+?)\s+(?:(CR|DR)\s+)?(?:₹|INR|Rs\.?)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)\s*(CR|DR)?$/i
    );
    if (!match) continue;

    const date = normalizeFlexibleDate(match[1]);
    const desc = match[2].trim();
    const amount = Number(match[4].replace(/,/g, ''));
    const flag = (match[3] || match[5] || '').toUpperCase();
    if (!date || !desc || !Number.isFinite(amount) || amount <= 0) continue;
    if (containsSensitiveSecret(desc)) continue;

    const isCredit = flag === 'CR' || /salary|refund|interest|credited/i.test(desc);
    const ambiguous = !flag && !isCredit && !/upi|paid|swiggy|amazon|rent|bill/i.test(desc);

    parsed.push({
      rowIndex: rowIndex++,
      title: desc.slice(0, 110),
      merchant: normalizeMerchantName(desc.split(/[\/|]/)[0] || desc) || 'PDF Entry',
      amount: Math.round(amount * 100) / 100,
      transactionType: isCredit ? 'income' : 'expense',
      transactionDate: date,
      paymentMethod: /upi/i.test(desc) ? 'UPI' : 'Statement',
      externalRefId: null,
      ambiguous,
    });
  }

  if (parsed.length === 0) {
    throw new Error(
      'No readable transaction lines found in PDF. Ensure the PDF contains selectable text (not a scanned image) or export as CSV.'
    );
  }

  return parsed;
}

export function getProviderEnvironmentStatus() {
  return {
    accountAggregatorConfigured: Boolean(
      process.env.AA_FIU_BASE_URL?.trim() && process.env.AA_FIU_CLIENT_ID?.trim()
    ),
    emailOAuthConfigured: Boolean(
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() && process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim()
    ),
    geminiAiConfigured: Boolean(
      process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY?.trim() !== 'MY_GEMINI_API_KEY'
    ),
  };
}

export function computeAutoTrackingSummary(db: DatabaseSync, userId: string) {
  const rows = db
    .prepare(
      `SELECT id, title, merchant, amount_paise, category, transaction_type, transaction_date
       FROM transactions
       WHERE user_id = ? AND review_status != 'rejected'
       ORDER BY transaction_date DESC`
    )
    .all(userId) as Array<{
    id: string;
    title: string;
    merchant: string;
    amount_paise: number;
    category: string;
    transaction_type: 'expense' | 'income';
    transaction_date: string;
  }>;

  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7);
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousMonth = prevDate.toISOString().slice(0, 7);
  const weekCutoff = new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);

  let weeklySpend = 0;
  let monthlySpend = 0;
  let previousMonthSpend = 0;
  const categoryMap = new Map<string, number>();
  const merchantCounts = new Map<string, { total: number; count: number }>();

  for (const row of rows) {
    if (row.transaction_type !== 'expense') continue;
    const amt = paiseToRupees(row.amount_paise);

    if (row.transaction_date >= weekCutoff) {
      weeklySpend += amt;
    }
    if (row.transaction_date.startsWith(currentMonth)) {
      monthlySpend += amt;
      categoryMap.set(row.category, (categoryMap.get(row.category) ?? 0) + amt);
    } else if (row.transaction_date.startsWith(previousMonth)) {
      previousMonthSpend += amt;
    }

    const merch = (row.merchant || row.title).trim();
    if (merch) {
      const prev = merchantCounts.get(merch) ?? { total: 0, count: 0 };
      merchantCounts.set(merch, { total: prev.total + amt, count: prev.count + 1 });
    }
  }

  const monthOverMonthDeltaPercent =
    previousMonthSpend > 0
      ? Math.round(((monthlySpend - previousMonthSpend) / previousMonthSpend) * 100)
      : null;

  const topCategories = Array.from(categoryMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount),
      percentage: monthlySpend > 0 ? Math.round((amount / monthlySpend) * 100) : 0,
    }));

  const recurringDetected = Array.from(merchantCounts.entries())
    .filter(([, info]) => info.count >= 2)
    .map(([merchant, info]) => ({
      merchant,
      estimatedMonthlyAmount: Math.round(info.total / info.count),
      occurrences: info.count,
    }))
    .slice(0, 5);

  const unusualAlerts: string[] = [];
  if (monthOverMonthDeltaPercent !== null && monthOverMonthDeltaPercent >= 15) {
    unusualAlerts.push(
      `This month's expenses are ${monthOverMonthDeltaPercent}% higher than last month.`
    );
  }
  const subSpend = categoryMap.get('Subscriptions') ?? 0;
  const entertainmentSpend = categoryMap.get('Entertainment') ?? 0;
  const potentialMonthlySavingsEstimate = Math.round((subSpend + entertainmentSpend) * 0.25);

  return {
    weeklySpend: Math.round(weeklySpend),
    monthlySpend: Math.round(monthlySpend),
    previousMonthSpend: Math.round(previousMonthSpend),
    monthOverMonthDeltaPercent,
    topCategories,
    recurringDetected,
    unusualAlerts,
    potentialMonthlySavingsEstimate,
  };
}
