export type Translator = (en: string, hi: string) => string;

export function sanitizeIndianMobile(raw: string): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length > 10 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function validateIndianMobile(raw: string, translate: Translator): string {
  const digits = sanitizeIndianMobile(raw);
  if (!digits) {
    return translate("Mobile number is required.", "मोबाइल नंबर आवश्यक है।");
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return translate(
      "Enter a valid 10-digit Indian mobile number starting with 6–9.",
      "6–9 से शुरू होने वाला 10 अंकों का मान्य भारतीय मोबाइल नंबर दर्ज करें।",
    );
  }
  return "";
}

export function validateFullName(raw: string, translate: Translator): string {
  const name = String(raw || "").trim().replace(/\s+/g, " ");
  if (!name) {
    return translate("Full name is required.", "पूरा नाम आवश्यक है।");
  }
  if (name.length < 2) {
    return translate(
      "Full name must be at least 2 characters.",
      "पूरा नाम कम से कम 2 अक्षरों का होना चाहिए।",
    );
  }
  if (name.length > 100) {
    return translate(
      "Full name must be 100 characters or fewer.",
      "पूरा नाम 100 अक्षरों से अधिक नहीं हो सकता।",
    );
  }
  if (!/^[\p{L}\s.'-]+$/u.test(name) || !/[\p{L}]/u.test(name)) {
    return translate(
      "Full name should contain letters only (no numbers or special symbols).",
      "पूरे नाम में केवल अक्षर होने चाहिए (अंक या विशेष चिह्न नहीं)।",
    );
  }
  return "";
}

export function validateEmail(
  raw: string,
  translate: Translator,
  { required = false } = {},
): string {
  const email = String(raw || "").trim();
  if (!email) {
    return required
      ? translate("Email address is required.", "ईमेल पता आवश्यक है।")
      : "";
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return translate(
      "Enter a valid email address (for example, name@example.com).",
      "मान्य ईमेल पता दर्ज करें (उदाहरण: name@example.com)।",
    );
  }
  return "";
}

export function validatePinCode(raw: string, translate: Translator): string {
  const pin = String(raw || "").replace(/\D/g, "");
  if (!pin) {
    return translate("PIN code is required.", "पिन कोड आवश्यक है।");
  }
  if (!/^[1-9]\d{5}$/.test(pin)) {
    return translate(
      "Enter a valid 6-digit Indian PIN code.",
      "मान्य 6 अंकों का भारतीय पिन कोड दर्ज करें।",
    );
  }
  return "";
}

export function validateAddressField(
  raw: string,
  labelEn: string,
  labelHi: string,
  translate: Translator,
): string {
  const value = String(raw || "").trim();
  if (!value) {
    return translate(`${labelEn} is required.`, `${labelHi} आवश्यक है।`);
  }
  if (value.length < 2) {
    return translate(
      `${labelEn} must be at least 2 characters.`,
      `${labelHi} कम से कम 2 अक्षरों का होना चाहिए।`,
    );
  }
  return "";
}

export function validateOtpCode(raw: string, translate: Translator): string {
  const otp = String(raw || "").trim();
  if (!/^\d{4}$/.test(otp)) {
    return translate(
      "Enter the complete 4-digit verification code.",
      "पूरा 4 अंकों का सत्यापन कोड दर्ज करें।",
    );
  }
  return "";
}

export function validateWalletAmount(raw: string, translate: Translator): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed || !/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return translate(
      "Enter a valid amount (numbers only, up to 2 decimals).",
      "मान्य राशि दर्ज करें (केवल अंक, अधिकतम 2 दशमलव तक)।",
    );
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 1) {
    return translate(
      "Enter an amount of at least ₹1.",
      "कम से कम ₹1 की राशि दर्ज करें।",
    );
  }
  if (value > 100000) {
    return translate(
      "Maximum single top-up is ₹1,00,000.",
      "एक बार में अधिकतम ₹1,00,000 जोड़ सकते हैं।",
    );
  }
  return "";
}
