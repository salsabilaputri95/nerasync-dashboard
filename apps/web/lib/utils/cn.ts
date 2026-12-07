export type ClassValue = string | false | null | undefined;

/** Menggabungkan nama kelas Tailwind secara ringan tanpa dependensi tambahan. */
export function cn(...inputs: ClassValue[]): string {
  return inputs.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).join(' ');
}
