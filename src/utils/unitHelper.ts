/**
 * 将表示数据大小的字符串（如 '1.5MB', '128*1024gb'）转换为字节数。
 * @param str - 输入的字符串。
 * @returns - 计算出的字节数（number）。如果无法解析，则返回 0。
 * @example
 * stringToBytes('1MB');        // 1048576
 * stringToBytes('1 MB');        // 1048576
 * stringToBytes('5.4MB');      // 5662310.4
 * stringToBytes('6,222,765 MB'); // 6525139624935
 * stringToBytes('128*1024gb'); // 140737488355328
 * stringToBytes('1e3kb');       // 1024000 (1000 * 1024)
 * stringToBytes('0.2gb');       // 214748364.8
 * stringToBytes('1024');        // 1024 (默认为字节)
 * stringToBytes('1tb');         // 1099511627776
 */
export function isNegativeByteInput(value: string): boolean {
  if (typeof value !== "string") return false;
  if (value.trim().startsWith("-")) return true;
  return stringToBytes(value) < 0;
}

const BYTE_UNITS: { [key: string]: number } = {
  b: 1,
  byte: 1,
  bytes: 1,
  k: 1024,
  kb: 1024,
  kib: 1024,
  kilobyte: 1024,
  m: 1024 ** 2,
  mb: 1024 ** 2,
  mib: 1024 ** 2,
  megabyte: 1024 ** 2,
  g: 1024 ** 3,
  gb: 1024 ** 3,
  gib: 1024 ** 3,
  gigabyte: 1024 ** 3,
  t: 1024 ** 4,
  tb: 1024 ** 4,
  tib: 1024 ** 4,
  terabyte: 1024 ** 4,
  p: 1024 ** 5,
  pb: 1024 ** 5,
  pib: 1024 ** 5,
  petabyte: 1024 ** 5,
};

const BYTE_UNIT_REGEX = new RegExp(
  `(${Object.keys(BYTE_UNITS).sort((a, b) => b.length - a.length).join("|")})$`,
);

const NORMALIZED_BYTE_UNIT_LABELS: Record<string, string> = {
  b: "B",
  k: "KB",
  kb: "KB",
  kib: "KiB",
  m: "MB",
  mb: "MB",
  mib: "MiB",
  g: "GB",
  gb: "GB",
  gib: "GiB",
  t: "TB",
  tb: "TB",
  tib: "TiB",
  p: "PB",
  pb: "PB",
  pib: "PiB",
};

const SHORTHAND_UNIT_PATTERN = Object.keys(NORMALIZED_BYTE_UNIT_LABELS)
  .sort((a, b) => b.length - a.length)
  .join("|");

const BYTE_SHORTHAND_AUTOCOMPLETE_REGEX = /^(\s*\d+(?:\.\d+)?)\s*([kmgtp])$/i;
const BYTE_COMPLETED_UNIT_REGEX = /^\s*\d+(?:\.\d+)?\s*(KB|MB|GB|TB|PB)$/i;
const BYTE_UNIT_NORMALIZE_REGEX = new RegExp(`^(\\s*\\d+(?:\\.\\d+)?)\\s*(${SHORTHAND_UNIT_PATTERN})\\s*$`, "i");
const TRAFFIC_CALIBRATION_INPUT_REGEX = new RegExp(`^\\s*(\\d+(?:\\.\\d+)?)\\s*(${SHORTHAND_UNIT_PATTERN})?\\s*$`, "i");

/**
 * Pure recursive-descent arithmetic evaluator for byte size expressions.
 * Avoids dynamic code evaluation so strict CSP policies without 'unsafe-eval'
 * never break input parsing, and parses leading-zero numbers as base-10.
 */
function evaluateByteExpression(expression: string): number | null {
  let pos = 0;
  const len = expression.length;

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < len && (expression[pos] === "+" || expression[pos] === "-")) {
      const op = expression[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
      if (!Number.isFinite(left)) return null;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;
    while (pos < len && (expression[pos] === "*" || expression[pos] === "/")) {
      const op = expression[pos++];
      const right = parseUnary();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
      if (!Number.isFinite(left)) return null;
    }
    return left;
  };

  const parseUnary = (): number | null => {
    if (pos < len && (expression[pos] === "+" || expression[pos] === "-")) {
      const op = expression[pos++];
      const operand = parseUnary();
      if (operand === null) return null;
      return op === "-" ? -operand : operand;
    }
    return parseNumber();
  };

  const parseNumber = (): number | null => {
    const start = pos;
    let hasDigits = false;
    while (pos < len && expression[pos] >= "0" && expression[pos] <= "9") {
      pos++;
      hasDigits = true;
    }
    if (pos < len && expression[pos] === ".") {
      pos++;
      while (pos < len && expression[pos] >= "0" && expression[pos] <= "9") {
        pos++;
        hasDigits = true;
      }
    }
    if (!hasDigits) return null;
    if (pos < len && (expression[pos] === "e" || expression[pos] === "E")) {
      pos++;
      if (pos < len && (expression[pos] === "+" || expression[pos] === "-")) {
        pos++;
      }
      const expStart = pos;
      while (pos < len && expression[pos] >= "0" && expression[pos] <= "9") {
        pos++;
      }
      if (pos === expStart) return null;
    }
    const parsed = Number(expression.slice(start, pos));
    return Number.isFinite(parsed) ? parsed : null;
  };

  const value = parseExpression();
  if (value === null || pos !== len || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

/**
 * 严格解析字节大小字符串：空字符串返回 0，合法表达式返回字节数，无法解析（含仅写单位无数字）时返回 null。
 * 可选 defaultUnit 指定纯数字（未写单位）时的默认单位，默认为 "b"。
 */
export function parseBytesStrict(str: string, defaultUnit: "b" | "gb" = "b"): number | null {
  if (typeof str !== "string") {
    return null;
  }
  const cleanStr = str.toLowerCase().replace(/,/g, "").replace(/\s/g, "");
  if (cleanStr.length === 0) {
    return 0;
  }

  let unit: string = defaultUnit;
  let numericPart = cleanStr;
  const match = cleanStr.match(BYTE_UNIT_REGEX);
  if (match) {
    unit = match[1];
    numericPart = cleanStr.substring(0, cleanStr.length - unit.length);
    if (numericPart === "") {
      return null;
    }
  }
  if (!/^[0-9.+*/e-]+$/i.test(numericPart)) {
    return null;
  }

  const value = evaluateByteExpression(numericPart);
  if (value === null) {
    return null;
  }
  const multiplier = BYTE_UNITS[unit];
  const result = Math.round(value * multiplier);
  return Number.isFinite(result) ? result : null;
}

/**
 * 自动补全简写流量单位（例如输入 100g / 100G -> 100 GB、1.5t / 1.5T -> 1.5 TB）。
 * 退格删减时（如 100 GB -> 100 G）不反向补全；全选后直接粘贴简写（如 500G）可立即补全；
 * 若用户紧接着继续敲出多余的 b/B（如手快输入 gb/tb），自动吞掉避免拼成 GBb。
 */
export function autocompleteByteUnitInput(nextValue: string, previousValue: string): string {
  if (typeof nextValue !== "string") return "";
  const prev = typeof previousValue === "string" ? previousValue : "";
  if (
    nextValue.length === prev.length + 1 &&
    nextValue.startsWith(prev) &&
    /^[bB]$/.test(nextValue[nextValue.length - 1]) &&
    BYTE_COMPLETED_UNIT_REGEX.test(prev)
  ) {
    return prev;
  }
  const isDeletingTail =
    nextValue.length < prev.length &&
    (prev.startsWith(nextValue) || /[kmgtp]\s*$/i.test(prev));
  if (isDeletingTail || nextValue === prev) {
    return nextValue;
  }
  const shorthandMatch = nextValue.match(BYTE_SHORTHAND_AUTOCOMPLETE_REGEX);
  if (shorthandMatch) {
    const numberPart = shorthandMatch[1].trim();
    const unitLetter = shorthandMatch[2].toUpperCase();
    return `${numberPart} ${unitLetter}B`;
  }
  return nextValue;
}

/**
 * 失焦时规范化简写单位（兼容粘贴 "500g"、"1.5t" 等场景），不改动数值精度。
 */
export function normalizeByteUnitShorthand(value: string): string {
  if (typeof value !== "string") return "";
  const match = value.match(BYTE_UNIT_NORMALIZE_REGEX);
  if (!match) return value;
  const numberPart = match[1].trim();
  const normalizedUnit = NORMALIZED_BYTE_UNIT_LABELS[match[2].toLowerCase()];
  return normalizedUnit ? `${numberPart} ${normalizedUnit}` : value;
}

/**
 * 严格解析流量校准输入（支持 b/k/kb/kib/m/mb/mib/g/gb/gib/t/tb/tib/p/pb/pib），非法或溢出返回 null。
 */
export function parseTrafficCalibrationInput(value: string): number | null {
  if (typeof value !== "string" || !TRAFFIC_CALIBRATION_INPUT_REGEX.test(value)) {
    return null;
  }
  const bytes = parseBytesStrict(value);
  if (bytes === null || !Number.isSafeInteger(bytes) || bytes < 0) {
    return null;
  }
  return bytes;
}

export function stringToBytes(str: string): number {
  const parsed = parseBytesStrict(str);
  return parsed === null ? 0 : parsed;
}

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let size = bytes;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  if (unitIndex === 0) {
    // 单位为B，不显示小数
    return `${Math.round(size)} ${units[unitIndex]}`;
  } else if (unitIndex >= 2 && bytes >= 1024**3) {
    return `${size.toFixed(2)} ${units[unitIndex]}`;
  } else if (size > 99.99) {
    return `${size.toFixed(1)} ${units[unitIndex]}`;
  } else {
    // 小于等于两位数，显示2位小数
    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }
}

export function formatTrafficLimitBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 GB";
  }
  return formatBytes(bytes);
}

/**
 * 解析流量阈值 / 重置流量额度输入：未写单位的纯数字默认按 GB 解析，
 * 显式单位按对应单位解析，非法值、负数或超出安全整数范围返回 null。
 */
export function parseTrafficLimitBytes(str: string): number | null {
  const bytes = parseBytesStrict(str, "gb");
  if (bytes === null || !Number.isSafeInteger(bytes) || bytes < 0) {
    return null;
  }
  return bytes;
}
