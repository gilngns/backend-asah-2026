import { z } from "zod";

export type FieldError = { field: string; message: string };

export const EYE_LABEL: Record<string, string> = { od: "mata kanan (OD)", os: "mata kiri (OS)" };

const isQuarter = (v: number) => Math.abs(v * 4 - Math.round(v * 4)) < 1e-6;

const rxNumber = z.preprocess((v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  const s = String(v).trim().replace(",", ".");
  if (s === "" || s === "-" || s === "—") return null;
  if (/^(pl|plano)$/i.test(s)) return 0;
  return Number(s);
}, z.number({ error: "Harus berupa angka." }).finite().nullable());

const eyeSchema = z.object({ sph: rxNumber, cyl: rxNumber, axis: rxNumber, add: rxNumber });
export const prescriptionSchema = z.object({ od: eyeSchema, os: eyeSchema });
export type PrescriptionInput = z.infer<typeof prescriptionSchema>;

export type PupilDistance = { right: number | null; left: number | null; total: number | null };

export function prescriptionErrors(rx: PrescriptionInput): FieldError[] {
  const out: FieldError[] = [];
  for (const eye of ["od", "os"] as const) {
    const e = rx[eye];
    const name = EYE_LABEL[eye];
    const add = (f: string, m: string) => out.push({ field: `prescription.${eye}.${f}`, message: m });
    if (e.sph === null && e.cyl === null) add("sph", `SPH atau CYL ${name} wajib diisi (isi 0 bila plano).`);
    if (e.sph !== null && (e.sph < -25 || e.sph > 25 || !isQuarter(e.sph)))
      add("sph", `SPH ${name} harus kelipatan 0,25 antara -25 dan +25.`);
    if (e.cyl !== null && (e.cyl < -10 || e.cyl > 10 || !isQuarter(e.cyl)))
      add("cyl", `CYL ${name} harus kelipatan 0,25 antara -10 dan +10.`);
    if (e.cyl !== null && e.cyl !== 0 && e.axis === null) add("axis", `Aksis ${name} wajib diisi karena ada silinder.`);
    if (e.axis !== null && (!Number.isInteger(e.axis) || e.axis < 0 || e.axis > 180))
      add("axis", `Aksis ${name} harus bilangan bulat 0-180.`);
    if (e.add !== null && (e.add < 0.5 || e.add > 4 || !isQuarter(e.add)))
      add("add", `ADD ${name} harus kelipatan 0,25 antara +0,50 dan +4,00.`);
  }
  return out;
}

export function pdErrors(pd: PupilDistance): { errors: FieldError[]; total: number | null } {
  const out: FieldError[] = [];
  if (pd.total === null && (pd.right === null || pd.left === null))
    out.push({ field: "pd", message: "Isi PD total, atau PD kanan dan kiri." });
  for (const [k, v] of [["right", pd.right], ["left", pd.left]] as const)
    if (v !== null && (v < 22 || v > 40)) out.push({ field: `pd.${k}`, message: "PD per mata harus 22-40 mm." });
  const total = pd.total ?? (pd.right !== null && pd.left !== null ? pd.right + pd.left : null);
  if (total !== null && (total < 45 || total > 80)) out.push({ field: "pd.total", message: "PD total harus 45-80 mm." });
  return { errors: out, total };
}
