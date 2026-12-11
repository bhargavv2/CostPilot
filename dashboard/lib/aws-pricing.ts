const EC2_HOURLY_USD: Record<string, number> = {
  "t2.nano": 0.0058,
  "t2.micro": 0.0116,
  "t2.small": 0.023,
  "t2.medium": 0.0464,
  "t2.large": 0.0928,
  "t3.nano": 0.0052,
  "t3.micro": 0.0104,
  "t3.small": 0.0208,
  "t3.medium": 0.0416,
  "t3.large": 0.0832,
  "t3.xlarge": 0.1664,
  "t3.2xlarge": 0.3328,
  "t3a.nano": 0.0047,
  "t3a.micro": 0.0094,
  "t3a.small": 0.0188,
  "t3a.medium": 0.0376,
  "t3a.large": 0.0752,
  "t4g.nano": 0.0042,
  "t4g.micro": 0.0084,
  "t4g.small": 0.0168,
  "t4g.medium": 0.0336,
  "t4g.large": 0.0672,
  "m5.large": 0.096,
  "m5.xlarge": 0.192,
  "m5.2xlarge": 0.384,
  "m6i.large": 0.096,
  "m6i.xlarge": 0.192,
  "m6i.2xlarge": 0.384,
  "c5.large": 0.085,
  "c5.xlarge": 0.17,
  "c5.2xlarge": 0.34,
  "c6i.large": 0.085,
  "c6i.xlarge": 0.17,
  "r5.large": 0.126,
  "r5.xlarge": 0.252,
  "r5.2xlarge": 0.504,
  "g4dn.xlarge": 0.526,
};

const SIZE_ORDER = ["nano", "micro", "small", "medium", "large", "xlarge", "2xlarge", "4xlarge", "8xlarge"];

export function estimateEc2MonthlyCost(instanceType: string, state: string): number {
  if (state !== "running") return 0;
  const known = EC2_HOURLY_USD[instanceType];
  if (known) return round2(known * 730);

  const [family = "t3", size = "medium"] = instanceType.split(".");
  const familyHourly: Record<string, number> = {
    t2: 0.0464,
    t3: 0.0416,
    t3a: 0.0376,
    t4g: 0.0336,
    m5: 0.048,
    m6i: 0.048,
    m6g: 0.0385,
    c5: 0.0425,
    c6i: 0.0425,
    r5: 0.063,
    r6i: 0.063,
    g4dn: 0.263,
  };
  const sizeScale: Record<string, number> = {
    nano: 0.125,
    micro: 0.25,
    small: 0.5,
    medium: 1,
    large: 2,
    xlarge: 4,
    "2xlarge": 8,
    "4xlarge": 16,
    "8xlarge": 32,
  };
  const base = familyHourly[family] ?? 0.048;
  const scale = sizeScale[size] ?? 1;
  return round2(base * scale * 730);
}

export function downsizeInstanceType(instanceType: string): string | null {
  const [family, size] = instanceType.split(".");
  if (!family || !size) return null;
  const idx = SIZE_ORDER.indexOf(size);
  if (idx <= 0) return null;
  return `${family}.${SIZE_ORDER[idx - 1]}`;
}

export function estimateEbsMonthlyCost(volumeType: string, sizeGb: number): number {
  const perGb: Record<string, number> = {
    gp2: 0.1,
    gp3: 0.08,
    io1: 0.125,
    io2: 0.125,
    st1: 0.045,
    sc1: 0.015,
    standard: 0.05,
  };
  return round2((perGb[volumeType] ?? 0.08) * Math.max(0, sizeGb));
}

export function estimateRdsMonthlyCost(
  instanceClass: string,
  allocatedStorageGb: number,
  multiAz: boolean
): number {
  const cleanClass = instanceClass.replace(/^db\./, "");
  const compute = round2(estimateEc2MonthlyCost(cleanClass, "running") * 1.45);
  const storage = round2(Math.max(20, allocatedStorageGb) * 0.115);
  const singleAz = round2(compute + storage);
  return round2(singleAz * (multiAz ? 2 : 1));
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function sanitizeForAi(text: string): string {
  return text
    .replace(/\b\d{12}\b/g, "****1234")
    .replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, "x.x.x.x");
}

export function toTfSafeName(name: string, fallback: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return clean || fallback;
}
