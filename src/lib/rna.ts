/**
 * Informations publiques d'une association par son numéro RNA (W + 9 chiffres) ou SIREN,
 * via l'API ouverte « Recherche d'entreprises » (data.gouv.fr, sans clé).
 */
export async function lookupAssociation(q: string) {
  const id = q.replace(/\s/g, "").toUpperCase();
  if (!/^(W\d{9}|\d{9}|\d{14})$/.test(id)) return { error: "Saisissez un numéro RNA (W123456789) ou un SIREN/SIRET." };
  try {
    const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(id)}&per_page=1`, { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
    if (!res.ok) return { error: `Service indisponible (${res.status}).` };
    const j = (await res.json()) as { results?: { siren: string; nom_complet: string; siege?: { siret?: string; adresse?: string; code_postal?: string; libelle_commune?: string; numero_voie?: string; type_voie?: string; libelle_voie?: string }; complements?: { identifiant_association?: string } }[] };
    const r = j.results?.[0];
    if (!r) return { error: "Aucune association trouvée avec ce numéro." };
    const sg = r.siege ?? {};
    return {
      name: r.nom_complet, siren: r.siren, siret: sg.siret ?? "", rna: r.complements?.identifiant_association ?? (id.startsWith("W") ? id : ""),
      address: [sg.numero_voie, sg.type_voie, sg.libelle_voie].filter(Boolean).join(" ") || (sg.adresse ?? ""), postalCode: sg.code_postal ?? "", city: sg.libelle_commune ?? "",
    };
  } catch { return { error: "Le service public ne répond pas : saisissez les informations à la main." }; }
}
