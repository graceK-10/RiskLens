export interface ScorePreview {
  inherentScore: number;
  inherentRating: "low" | "medium" | "high" | "critical";
  residualScore: number;
  residualRating: "low" | "medium" | "high" | "critical";
}

export function scoreToRating(
  score: number
): "low" | "medium" | "high" | "critical" {
  if (score <= 4) return "low";
  if (score <= 9) return "medium";
  if (score <= 16) return "high";
  return "critical";
}

export function previewRiskScores(
  likelihood: number,
  impact: number,
  controlEffectiveness: number
): ScorePreview {
  const safeL = Math.min(5, Math.max(1, Math.round(likelihood)));
  const safeI = Math.min(5, Math.max(1, Math.round(impact)));
  const safeE = Math.min(5, Math.max(1, Math.round(controlEffectiveness)));

  const inherentScore = safeL * safeI;
  const reductionFactor = 1.0 - (safeE - 1) * 0.15;
  const residualScore = Math.max(1, Math.round(inherentScore * reductionFactor));

  return {
    inherentScore,
    inherentRating: scoreToRating(inherentScore),
    residualScore,
    residualRating: scoreToRating(residualScore),
  };
}

export const COMPLIANCE_FRAMEWORKS = [
  { value: "general_grc", label: "General GRC" },
  { value: "iso_27001", label: "ISO 27001" },
  { value: "nist_csf", label: "NIST CSF" },
  { value: "soc_2", label: "SOC 2" },
] as const;

export function formatFrameworkLabel(framework: string): string {
  const match = COMPLIANCE_FRAMEWORKS.find((item) => item.value === framework);
  if (match) return match.label;
  return formatLabel(framework);
}

export function formatLabel(snakeCase: string): string {
  return snakeCase
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function ratingBadgeClasses(rating: string): string {
  switch (rating) {
    case "critical":
      return "bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-600/20";
    case "high":
      return "bg-orange-100 text-orange-800 ring-1 ring-inset ring-orange-600/20";
    case "medium":
      return "bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-600/20";
    default:
      return "bg-emerald-100 text-emerald-800 ring-1 ring-inset ring-emerald-600/20";
  }
}
