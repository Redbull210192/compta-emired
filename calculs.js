// Calculs de la compta (mêmes règles que FinTrack / Base44, vérifiées le 01/12/2026).
// - Encaissé = montant réellement reçu sur les échéances validées (montant_encaisse, sinon montant).
// - Commission closer/setter = % × montant de chaque échéance client validée, si un closer/setter est nommé.
// - Net d'une formation = encaissé − dépenses − commissions. Un net négatif n'est pas partagé (0).
// - Gagné par partenaire = sa part du net positif + les dépenses qu'il a payées (« Payé par »)
//   + sa part des entrées d'ouverture. Versé = versements + entrées déjà payées. Solde dû = gagné − versé.
// - Une vente remboursée ne compte plus dans l'encaissé.
(function (root) {
  const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
  const moisDe = (date) => (date || '').slice(0, 7);

  function dansPeriode(mois, periode) {
    if (!periode || periode.type === 'tout') return true;
    if (periode.type === 'mois') return mois === periode.valeur;
    if (periode.type === 'annee') return (mois || '').slice(0, 4) === periode.valeur;
    return true;
  }

  function echeancesValidees(vente) {
    if (vente.statut === 'remboursee') return [];
    return (vente.echeances || []).filter((e) => e.statut === 'valide');
  }

  function commissionVente(vente, e) {
    let c = 0;
    if (vente.closer_nom) c += (Number(vente.closer_pourcentage) || 0) / 100 * Number(e.montant || 0);
    if (vente.setter_nom) c += (Number(vente.setter_pourcentage) || 0) / 100 * Number(e.montant || 0);
    return c;
  }

  function totauxFormation(fid, d, periode) {
    let ca = 0, brut = 0, com = 0, dep = 0;
    for (const v of d.ventes.filter((v) => v.formation_id === fid)) {
      for (const e of echeancesValidees(v)) {
        if (!dansPeriode(e.mois || moisDe(e.date_prevue), periode)) continue;
        ca += Number(e.montant_encaisse ?? e.montant ?? 0);
        brut += Number(e.montant || 0);
        com += commissionVente(v, e);
      }
    }
    for (const x of d.depenses.filter((x) => x.formation_id === fid)) {
      if (dansPeriode(moisDe(x.date_depense), periode)) dep += Number(x.montant || 0);
    }
    if (periode && periode.type !== 'tout') {
      // Vue par période (comme FinTrack) : les commissions comptées sont celles prévues ce mois-là
      // dans le suivi des commissions, et elles s'affichent avec les dépenses.
      com = 0;
      for (const c of (d.commissions || []).filter((c) => c.formation_id === fid)) {
        for (const e of c.echeances || []) if (dansPeriode(e.mois || moisDe(e.date_prevue), periode)) com += Number(e.montant || 0);
      }
      return { ca: r2(ca), brut: r2(brut), commissions: r2(com), depenses: r2(dep + com), net: r2(ca - dep - com) };
    }
    return { ca: r2(ca), brut: r2(brut), commissions: r2(com), depenses: r2(dep), net: r2(ca - dep - com) };
  }

  function soldes(d) {
    const P = {};
    const ajoute = (email, nom, champ, montant) => {
      const k = (email || nom || '?').toLowerCase();
      P[k] = P[k] || { email: email || '', nom: nom || email, gagne: 0, verse: 0 };
      if (nom && !P[k].nom) P[k].nom = nom;
      P[k][champ] += montant;
    };
    const nomDe = (email) => {
      const p = (d.profils || []).find((p) => p.email.toLowerCase() === (email || '').toLowerCase());
      return p ? p.nom : email;
    };
    for (const f of d.formations) {
      const t = totauxFormation(f.id, d, { type: 'tout' });
      const net = Math.max(0, t.net);
      for (const p of f.repartition || []) ajoute(p.email, p.nom, 'gagne', net * Number(p.pourcentage) / 100);
    }
    for (const x of d.depenses) {
      if (x.payeur) ajoute(x.payeur.includes('@') ? x.payeur : '', x.payeur.includes('@') ? nomDe(x.payeur) : x.payeur, 'gagne', Number(x.montant || 0));
    }
    for (const e of d.entrees_ouverture) {
      for (const p of e.repartition || []) {
        ajoute(p.email, p.nom, 'gagne', Number(p.montant_verse || 0));
        if (e.deja_paye) ajoute(p.email, p.nom, 'verse', Number(p.montant_verse || 0));
      }
    }
    for (const v of d.versements) ajoute(v.partenaire_email, v.partenaire_nom || nomDe(v.partenaire_email), 'verse', Number(v.montant || 0));
    return Object.values(P).map((p) => ({ ...p, gagne: r2(p.gagne), verse: r2(p.verse), solde: r2(p.gagne - p.verse) }));
  }

  root.Calculs = { r2, moisDe, dansPeriode, totauxFormation, soldes, commissionVente, echeancesValidees };
  if (typeof module !== 'undefined') module.exports = root.Calculs;
})(typeof window !== 'undefined' ? window : globalThis);
