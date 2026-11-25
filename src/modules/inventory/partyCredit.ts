export type CreditPolicy = "warn" | "block";
export interface CreditPreview {
  policy: CreditPolicy | null;
  limit: string | null;
  current: string;
  projected: string;
  excess: string;
}
