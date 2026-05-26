/** Normalisasi nomor WA/HP Indonesia: hanya digit, konversi 62→0, max 15 digit */
export const normalizePhoneInput = (raw) => {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('62')) digits = `0${digits.slice(2)}`;
  return digits.slice(0, 15);
};
