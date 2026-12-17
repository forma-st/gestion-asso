/** Cellule CSV (séparateur « ; ») : guillemets si besoin, et neutralisation des formules
 *  (une saisie commençant par = + - @ ne doit pas s'exécuter à l'ouverture dans un tableur). Les nombres restent des nombres. */
export function csvCell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
