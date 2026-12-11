import { ai, type EyeRx, type PrescriptionResult, type UploadedImage } from "../../integrations/ai-service.js";
import { EYE_LABEL } from "./prescriptions.schema.js";

const FIELD_LABEL: Record<string, string> = { sph: "SPH", cyl: "CYL", axis: "Aksis", add: "ADD" };

const GENERAL_WARNINGS: Record<string, [string | null, string]> = {
  pd_missing: ["pd", "PD tidak ada di resep. Isi sendiri atau ukur di toko."],
  pd_incomplete: ["pd", "PD per mata hanya terbaca satu sisi, mohon dicek."],
  pd_out_of_range: ["pd", "Nilai PD terlihat janggal, mohon dicek."],
  pd_right_out_of_range: ["pd", "PD kanan terlihat janggal, mohon dicek."],
  pd_left_out_of_range: ["pd", "PD kiri terlihat janggal, mohon dicek."],
  add_differs_between_eyes: ["os.add", "ADD kanan dan kiri berbeda, mohon dicek."],
  not_a_prescription: [null, "Foto ini sepertinya bukan resep kacamata."],
  no_prescription_values_found: [null, "Angka resep tidak terbaca. Coba foto lebih jelas atau isi manual."],
};

const fmtPower = (v: number | null) => (v === null ? "" : v === 0 ? "0.00" : (v > 0 ? "+" : "") + v.toFixed(2));

function toForm(e: EyeRx) {
  return { sph: fmtPower(e.sph), cyl: fmtPower(e.cyl), axis: e.axis === null ? "" : String(e.axis), add: fmtPower(e.add) };
}

export function describeWarning(code: string): { code: string; field: string | null; message: string } {
  const m = /^(right|left)\.(sph|cyl|axis|add)_?(.*)$/.exec(code) ?? /^(right|left)\.(missing)$/.exec(code);
  if (m) {
    const eye = m[1] === "right" ? "od" : "os";
    const field = m[2] === "missing" ? "sph" : m[2];
    const where = `${FIELD_LABEL[field]} ${EYE_LABEL[eye]}`;
    const reason = m[2] === "missing" || m[3] === "missing" ? "tidak terbaca" : "terlihat janggal";
    return { code, field: `${eye}.${field}`, message: `${where} ${reason}, mohon dicek.` };
  }
  const g = GENERAL_WARNINGS[code];
  return { code, field: g?.[0] ?? null, message: g?.[1] ?? "Ada nilai yang perlu dicek ulang." };
}

export function mapOcrResult(r: PrescriptionResult) {
  return {
    isPrescription: r.is_prescription,
    status: r.status,
    needsReview: r.needs_review,
    form: { od: toForm(r.right), os: toForm(r.left) },
    values: { od: r.right, os: r.left },
    pd: { total: r.pd, right: r.pd_right, left: r.pd_left },
    warnings: r.warnings.map(describeWarning),
    engine: r.engine,
    fallbackFrom: r.fallback_from,
  };
}

export async function readPrescription(file: UploadedImage) {
  return mapOcrResult(await ai.prescriptionOcr(file));
}
