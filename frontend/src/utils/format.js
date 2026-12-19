const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const withDecimals = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// 84470 -> "Rs. 84,470"   350.5 -> "Rs. 350.50"   -1500 -> "-Rs. 1,500"
export function formatMoney(value) {
  const n = Math.round((Number(value) || 0) * 100) / 100;
  const text = Number.isInteger(n) ? whole.format(Math.abs(n)) : withDecimals.format(Math.abs(n));
  return `${n < 0 ? "-" : ""}Rs. ${text}`;
}

// 1500 -> "1.5k"   60000 -> "60k"   (for chart axes)
export function compactMoney(value) {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1000) return `${Math.round(n / 100) / 10}k`;
  return String(n);
}

// "2026-12-09" -> "9 Dec 2026"
export function formatDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// "2026-12" -> "December 2026"
export function formatMonth(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1).toLocaleString("en-US", { month: "long", year: "numeric" });
}