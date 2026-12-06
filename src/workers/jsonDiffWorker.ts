export interface DiffLine {
  type: 'equal' | 'add' | 'remove';
  leftLineNum: number | null;
  rightLineNum: number | null;
  content: string;
}

export interface DiffStats {
  added: number;
  removed: number;
  unchanged: number;
  isSemanticallyEqual: boolean;
}

export interface DiffWorkerRequest {
  id: number;
  action: 'diff' | 'format';
  leftText: string;
  rightText?: string;
  sortKeys: boolean;
  indent: number;
  minify?: boolean;
}

export interface DiffWorkerResponse {
  id: number;
  action: 'diff' | 'format';
  lines?: DiffLine[];
  stats?: DiffStats;
  formattedSingle?: string;
  leftFormatted?: string;
  rightFormatted?: string;
  leftError: string | null;
  rightError: string | null;
}

/**
 * Recursively sorts object keys alphabetically while preserving array order
 */
function deepSortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(deepSortKeys);
  }
  if (value !== null && typeof value === 'object') {
    const sortedObj: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort((a, b) =>
      a.localeCompare(b)
    );
    for (const key of keys) {
      sortedObj[key] = deepSortKeys((value as Record<string, unknown>)[key]);
    }
    return sortedObj;
  }
  return value;
}

/**
 * Formats V8 JSON.parse SyntaxError with exact Line and Column numbers
 */
function formatJsonSyntaxError(err: unknown, rawText: string): string {
  if (!(err instanceof Error)) return 'Invalid JSON syntax';
  const msg = err.message;
  const posMatch = msg.match(/position\s+(\d+)/i);
  if (posMatch) {
    const pos = parseInt(posMatch[1], 10);
    const upToError = rawText.slice(0, pos);
    const line = upToError.split('\n').length;
    const lastNewline = upToError.lastIndexOf('\n');
    const column = pos - lastNewline;
    return `${msg} (Line ${line}, Col ${column})`;
  }
  return msg;
}

function normalizeJson(
  raw: string,
  sortKeys: boolean,
  indent: number,
  minify = false
): { formatted: string; error: string | null } {
  if (!raw.trim()) {
    return { formatted: '', error: null };
  }
  try {
    const parsed = JSON.parse(raw);
    const processed = sortKeys ? deepSortKeys(parsed) : parsed;
    const formatted = minify
      ? JSON.stringify(processed)
      : JSON.stringify(processed, null, indent);
    return { formatted, error: null };
  } catch (err) {
    return { formatted: raw, error: formatJsonSyntaxError(err, raw) };
  }
}

/**
 * Computes line-by-line diff with common prefix/suffix trimming for speed on large payloads
 */
function computeLineDiff(leftStr: string, rightStr: string): { lines: DiffLine[]; stats: DiffStats } {
  const leftArr = leftStr === '' ? [] : leftStr.split('\n');
  const rightArr = rightStr === '' ? [] : rightStr.split('\n');

  let start = 0;
  while (
    start < leftArr.length &&
    start < rightArr.length &&
    leftArr[start] === rightArr[start]
  ) {
    start++;
  }

  let leftEnd = leftArr.length - 1;
  let rightEnd = rightArr.length - 1;
  while (
    leftEnd >= start &&
    rightEnd >= start &&
    leftArr[leftEnd] === rightArr[rightEnd]
  ) {
    leftEnd--;
    rightEnd--;
  }

  const result: DiffLine[] = [];
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  // 1. Common Prefix
  for (let i = 0; i < start; i++) {
    result.push({
      type: 'equal',
      leftLineNum: i + 1,
      rightLineNum: i + 1,
      content: leftArr[i]
    });
    unchanged++;
  }

  // 2. Changed Middle Window
  const midLeft = leftArr.slice(start, leftEnd + 1);
  const midRight = rightArr.slice(start, rightEnd + 1);
  const m = midLeft.length;
  const n = midRight.length;

  // Use DP LCS when matrix fits comfortably in memory (< 4M cells), else fast lookahead
  if (m * n <= 4_000_000) {
    const dp = new Int32Array((m + 1) * (n + 1));
    const width = n + 1;

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midLeft[i] === midRight[j]) {
          dp[i * width + j] = dp[(i + 1) * width + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * width + j];
          const right = dp[i * width + (j + 1)];
          dp[i * width + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midLeft[i] === midRight[j]) {
        result.push({
          type: 'equal',
          leftLineNum: start + i + 1,
          rightLineNum: start + j + 1,
          content: midLeft[i]
        });
        unchanged++;
        i++;
        j++;
      } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
        result.push({
          type: 'remove',
          leftLineNum: start + i + 1,
          rightLineNum: null,
          content: midLeft[i]
        });
        removed++;
        i++;
      } else {
        result.push({
          type: 'add',
          leftLineNum: null,
          rightLineNum: start + j + 1,
          content: midRight[j]
        });
        added++;
        j++;
      }
    }

    while (i < m) {
      result.push({
        type: 'remove',
        leftLineNum: start + i + 1,
        rightLineNum: null,
        content: midLeft[i]
      });
      removed++;
      i++;
    }

    while (j < n) {
      result.push({
        type: 'add',
        leftLineNum: null,
        rightLineNum: start + j + 1,
        content: midRight[j]
      });
      added++;
      j++;
    }
  } else {
    // Fallback for huge >10,000-line changed windows
    for (let i = 0; i < m; i++) {
      result.push({
        type: 'remove',
        leftLineNum: start + i + 1,
        rightLineNum: null,
        content: midLeft[i]
      });
      removed++;
    }
    for (let j = 0; j < n; j++) {
      result.push({
        type: 'add',
        leftLineNum: null,
        rightLineNum: start + j + 1,
        content: midRight[j]
      });
      added++;
    }
  }

  // 3. Common Suffix
  const suffixCount = leftArr.length - 1 - leftEnd;
  for (let k = 0; k < suffixCount; k++) {
    const lIdx = leftEnd + 1 + k;
    const rIdx = rightEnd + 1 + k;
    result.push({
      type: 'equal',
      leftLineNum: lIdx + 1,
      rightLineNum: rIdx + 1,
      content: leftArr[lIdx]
    });
    unchanged++;
  }

  return {
    lines: result,
    stats: {
      added,
      removed,
      unchanged,
      isSemanticallyEqual: added === 0 && removed === 0
    }
  };
}

self.onmessage = (e: MessageEvent<DiffWorkerRequest>) => {
  const { id, action, leftText, rightText = '', sortKeys, indent, minify = false } = e.data;

  if (action === 'format') {
    const { formatted, error } = normalizeJson(leftText, sortKeys, indent, minify);
    const response: DiffWorkerResponse = {
      id,
      action: 'format',
      formattedSingle: error ? '' : formatted,
      leftError: error,
      rightError: null
    };
    self.postMessage(response);
    return;
  }

  const leftNorm = normalizeJson(leftText, sortKeys, indent, false);
  const rightNorm = normalizeJson(rightText, sortKeys, indent, false);

  const { lines, stats } = computeLineDiff(leftNorm.formatted, rightNorm.formatted);

  const response: DiffWorkerResponse = {
    id,
    action: 'diff',
    lines,
    stats,
    leftFormatted: leftNorm.error ? undefined : leftNorm.formatted,
    rightFormatted: rightNorm.error ? undefined : rightNorm.formatted,
    leftError: leftNorm.error,
    rightError: rightNorm.error
  };

  self.postMessage(response);
};