import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";

const names = new Intl.DisplayNames(["en"], { type: "region" });
export const countries = getCountries()
  .map((country) => ({
    country,
    name: names.of(country),
    code: "+" + getCountryCallingCode(country),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const compact = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[\s().-]/g, "")
    .replace(/^00/, "+");

// Split pasted numbers, contact imports and existing records while retaining partial input.
export function mobileParts(value = "", country = "PK", existing = false) {
  const digits = compact(value);
  if (country === "PK" && /^(?:\+?92)?0?3\d{9}$/.test(digits))
    return { country, local: digits.slice(-10) };
  if (/^\+\d+$/.test(digits) || (existing && /^[1-9]\d{7,14}$/.test(digits))) {
    const number = parsePhoneNumberFromString(
      digits.startsWith("+") ? digits : "+" + digits,
    );
    if (number && (existing || number.isPossible())) {
      const region =
        number.country ||
        countries.find((c) => c.code === "+" + number.countryCallingCode)
          ?.country;
      if (region) return { country: region, local: number.nationalNumber };
    }
  }
  return { country, local: value ?? "" };
}

export function fullMobile({ country, local }) {
  const digits = compact(local);
  if (!/^\d+$/.test(digits)) return "";
  if (country === "PK")
    return /^0?3\d{9}$/.test(digits) ? "+92" + digits.slice(-10) : "";
  const number = parsePhoneNumberFromString(digits, country);
  if (
    !number?.isPossible() ||
    number.countryCallingCode !== getCountryCallingCode(country)
  )
    return "";
  return number.number;
}
