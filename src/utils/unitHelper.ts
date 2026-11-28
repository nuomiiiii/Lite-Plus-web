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

/**
 * 严格解析字节大小字符串：空字符串返回 0，合法表达式返回字节数，无法解析时返回 null（不会静默变 0）。
 */
export function parseBytesStrict(str: string): number | null {
  if (typeof str !== "string") {
    return null;
  }
  const cleanStr = str.toLowerCase().replace(/,/g, "").replace(/\s/g, "");
  if (cleanStr.length === 0) {
    return 0;
  }

  let unit = "b";
  let numericPart = cleanStr;
  const match = cleanStr.match(BYTE_UNIT_REGEX);
  if (match) {
    unit = match[1];
    numericPart = cleanStr.substring(0, cleanStr.length - unit.length);
  }
  if (numericPart === "") {
    numericPart = "1";
  }
  if (!/^[0-9.+*/e-]+$/i.test(numericPart)) {
    return null;
  }

  try {
    const value = new Function(`return (${numericPart})`)();
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return null;
    }
    const multiplier = BYTE_UNITS[unit];
    const result = Math.round(value * multiplier);
    return Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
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
