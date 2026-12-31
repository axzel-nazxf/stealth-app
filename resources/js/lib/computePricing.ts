export const FLEX_HOURS = [4, 10, 20, 30, 60, 120, 240, 480, 720];
export const FLEX_HOURLY_RATE = 0.008928576;
export const FLEX_MONTHLY_PRICE = 6;
export const FLEX_HOURS_CAP = 672;
export const PRO_SIZES: Array<{ ram: string; vcpu: number; price: number }> = [
  { ram: '4 GiB', vcpu: 1, price: 32 },
  { ram: '8 GiB', vcpu: 2, price: 64 },
  { ram: '16 GiB', vcpu: 4, price: 128 },
  { ram: '32 GiB', vcpu: 8, price: 256 },
];

export const flexCost = (hours: number) =>
  FLEX_HOURLY_RATE * Math.min(hours, FLEX_HOURS_CAP);
