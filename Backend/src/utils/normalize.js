export const cleanPhone = (s) =>
  String(s || "")
    .replace(/\s+/g, " ")
    .trim();
export const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Karachi" });
export function numberKey(raw) {
  const s = String(raw || "").trim();
  if (!/^\+?[\d\s().-]+$/.test(s)) return "";
  const digits = s.replace(/\D/g, "").replace(/^00/, "");
  const pk = digits.replace(/^(?:92)?0?(3\d{9})$/, "92$1");
  if (/^923\d{9}$/.test(pk)) return pk;
  return !digits.startsWith("92") && /^[1-9]\d{7,14}$/.test(digits)
    ? digits
    : "";
}
