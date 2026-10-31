/**
 * Onboarding form values, validation and the "Save Draft" store (this browser only). The backend
 * contract is POST /v1/me/onboarding (docs/api/mvp-contract.md, "Accounts").
 */
import type { EmploymentStatus, IncomeSource } from "@lendwise/api-types";

import { fullNameError, normaliseUgMobile } from "./auth/validation";
import { parseDateOfBirth } from "./identity";

export const EMPLOYMENT_OPTIONS: { value: EmploymentStatus; label: string }[] = [
  { value: "employed", label: "Employed" },
  { value: "self_employed", label: "Self-employed" },
  { value: "student", label: "Student" },
  { value: "unemployed", label: "Unemployed" },
  { value: "other", label: "Other" },
];

export const INCOME_SOURCE_OPTIONS: { value: IncomeSource; label: string }[] = [
  { value: "salary", label: "Salary" },
  { value: "business", label: "Business" },
  { value: "farming", label: "Farming" },
  { value: "remittances", label: "Money from family or friends" },
  { value: "pension", label: "Pension" },
  { value: "other", label: "Other" },
];

export const NATIONALITIES = [
  "Ugandan",
  "Kenyan",
  "Tanzanian",
  "Rwandan",
  "Burundian",
  "South Sudanese",
  "Congolese (DRC)",
  "Other",
] as const;

/** Uganda's districts, for the "District of residence" suggestions. Typing another name is allowed. */
export const DISTRICTS = [
  "Abim", "Adjumani", "Agago", "Alebtong", "Amolatar", "Amudat", "Amuria", "Amuru", "Apac", "Arua",
  "Budaka", "Bududa", "Bugiri", "Bugweri", "Buhweju", "Buikwe", "Bukedea", "Bukomansimbi",
  "Bukwo", "Bulambuli", "Buliisa", "Bundibugyo", "Bunyangabu", "Bushenyi", "Busia", "Butaleja",
  "Butambala", "Butebo", "Buvuma", "Buyende", "Dokolo", "Gomba", "Gulu", "Hoima", "Ibanda", "Iganga",
  "Isingiro", "Jinja", "Kaabong", "Kabale", "Kabarole", "Kaberamaido", "Kagadi", "Kakumiro",
  "Kalaki", "Kalangala", "Kaliro", "Kalungu", "Kampala", "Kamuli", "Kamwenge", "Kanungu", "Kapchorwa",
  "Kapelebyong", "Karenga", "Kasese", "Kassanda", "Katakwi", "Kayunga", "Kazo", "Kibaale", "Kiboga",
  "Kibuku", "Kikuube", "Kiruhura", "Kiryandongo", "Kisoro", "Kitagwenda", "Kitgum", "Koboko", "Kole",
  "Kotido", "Kumi", "Kwania", "Kween", "Kyankwanzi", "Kyegegwa", "Kyenjojo", "Kyotera", "Lamwo",
  "Lira", "Luuka", "Luwero", "Lwengo", "Lyantonde", "Madi-Okollo", "Manafwa", "Maracha", "Masaka",
  "Masindi", "Mayuge", "Mbale", "Mbarara", "Mitooma", "Mityana", "Moroto", "Moyo", "Mpigi", "Mubende",
  "Mukono", "Nabilatuk", "Nakapiripirit", "Nakaseke", "Nakasongola", "Namayingo", "Namisindwa",
  "Namutumba", "Napak", "Nebbi", "Ngora", "Ntoroko", "Ntungamo", "Nwoya", "Obongi", "Omoro", "Otuke",
  "Oyam", "Pader", "Pakwach", "Pallisa", "Rakai", "Rubanda", "Rubirizi", "Rukiga", "Rukungiri",
  "Rwampara", "Sembabule", "Serere", "Sheema", "Sironko", "Soroti", "Terego", "Tororo", "Wakiso",
  "Yumbe", "Zombo",
];

export interface PersonalDetails {
  fullName: string;
  /** As typed: "DD / MM / YYYY". */
  dateOfBirth: string;
  /** The national part after the fixed +256, as typed. */
  phone: string;
  nationality: string;
  district: string;
  address: string;
}

export interface IncomeDetails {
  employmentStatus: EmploymentStatus | "";
  occupation: string;
  employer: string;
  incomeSource: IncomeSource | "";
  /** Digits as typed, grouped for display. */
  monthlyIncome: string;
}

export const EMPTY_PERSONAL: PersonalDetails = {
  fullName: "",
  dateOfBirth: "",
  phone: "",
  nationality: "",
  district: "",
  address: "",
};

export const EMPTY_INCOME: IncomeDetails = {
  employmentStatus: "",
  occupation: "",
  employer: "",
  incomeSource: "",
  monthlyIncome: "",
};

export type Errors<T> = Partial<Record<keyof T, string>>;

/** "14051996" or "14/5/1996" → "14 / 05 / 1996" as the borrower types. */
export function maskDate(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean);
  return parts.join(" / ");
}

/** The ISO date from "DD / MM / YYYY", or the problem with it. */
export function dateOfBirthIso(value: string, now?: Date): { ok: true; iso: string } | { ok: false; error: string } {
  const [day = "", month = "", year = ""] = value.split("/").map((part) => part.trim());
  const result = parseDateOfBirth({ day, month, year }, now);
  return result.ok ? result : { ok: false, error: result.error };
}

function text(value: string, label: string, min: number, max: number): string | null {
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) return `Enter your ${label}.`;
  if (clean.length < min) return `Enter your full ${label}.`;
  if (clean.length > max) return `Use ${max} characters or fewer.`;
  return null;
}

export function personalErrors(values: PersonalDetails, now?: Date): Errors<PersonalDetails> {
  const errors: Errors<PersonalDetails> = {};
  const name = fullNameError(values.fullName);
  if (name) errors.fullName = name;
  const dob = dateOfBirthIso(values.dateOfBirth, now);
  if (!dob.ok) errors.dateOfBirth = dob.error;
  if (!normaliseUgMobile(values.phone)) {
    errors.phone = "Enter an MTN or Airtel number in your name, like 772 123 456.";
  }
  if (!values.nationality) errors.nationality = "Select your nationality.";
  const district = text(values.district, "district", 2, 60);
  if (district) errors.district = district;
  const address = text(values.address, "village, parish or area", 2, 200);
  if (address) errors.address = address;
  return errors;
}

export function incomeErrors(values: IncomeDetails): Errors<IncomeDetails> {
  const errors: Errors<IncomeDetails> = {};
  if (!values.employmentStatus) errors.employmentStatus = "Choose your employment status.";
  const occupation = text(values.occupation, "occupation", 2, 100);
  if (occupation) errors.occupation = occupation;
  if (values.employer.trim().length > 150) errors.employer = "Use 150 characters or fewer.";
  if (!values.incomeSource) errors.incomeSource = "Select your main source of income.";
  const amount = incomeDigits(values.monthlyIncome);
  if (amount === "") errors.monthlyIncome = "Enter your estimated monthly income. Enter 0 if you have none.";
  else if (Number(amount) > 1_000_000_000) errors.monthlyIncome = "Enter an amount up to UGX 1,000,000,000.";
  return errors;
}

/** "1,200,000" → "1200000" (whole shillings), or "" when empty. */
export function incomeDigits(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits;
}

/** Groups digits with commas as the borrower types: "1200000" → "1,200,000". */
export function groupThousands(value: string): string {
  const digits = incomeDigits(value).slice(0, 10);
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// --- Save Draft -----------------------------------------------------------------------------

export const DRAFT_KEY = "lw-onboarding-draft";

export interface Draft {
  step: number;
  personal: PersonalDetails;
  income: IncomeDetails;
}

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<Draft>;
    return {
      step: typeof draft.step === "number" ? draft.step : 1,
      personal: { ...EMPTY_PERSONAL, ...draft.personal },
      income: { ...EMPTY_INCOME, ...draft.income },
    };
  } catch {
    return null;
  }
}

export function saveDraft(draft: Draft): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage blocked: nothing was saved.
  }
}
