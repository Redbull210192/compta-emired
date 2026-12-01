// Compta maison Emired School (remplace Base44 FinTrack) · 01/12/2026
const SUPABASE_URL = 'https://cnskbchkprpzzgrdpbkm.supabase.co';
const SUPABASE_CLE = 'sb_publishable_3lHwv9a7Tx_Xv_5w0WLQYw_-uau9t62'; // clé publique, faite pour le navigateur (les verrous RLS protègent les données)
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_CLE);
const C = window.Calculs;

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = (n) => (Number(n) || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const auj = () => new Date().toISOString().slice(0, 10);
const moisCourant = () => auj().slice(0, 7);
const nomMois = (m) => { const [a, mo] = m.split('-'); return new Date(+a, +mo - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase()); };
const ajouteMois = (date, n) => { const d = new Date(date + 'T12:00:00'); const j = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const fin = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(j, fin)); return d.toISOString().slice(0, 10); };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 3000); }

const ETAT = { moi: null, profil: null, d: null };
const estAdmin = () => ETAT.profil?.role === 'admin';

// ---------- Connexion ----------
async function demarrer() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return montrerConnexion();
  ETAT.moi = data.session.user;
  await chargerTout();
  $('#connexion').hidden = true; $('#appli').hidden = false;
  window.addEventListener('hashchange', afficher);
  afficher();
}
function montrerConnexion() {
  $('#appli').hidden = true; $('#connexion').hidden = false;
  $('#form-connexion').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#email-connexion').value.trim();
    $('#msg-connexion').textContent = 'Envoi…';
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
    $('#msg-connexion').textContent = error ? 'Erreur : ' + error.message : 'C\'est envoyé : ouvrez le lien reçu par mail sur cet appareil.';
  };
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' && !ETAT.d) demarrer(); if (ev === 'SIGNED_OUT') location.reload(); });

async function chargerTout() {
  const tables = ['profils', 'formations', 'ventes', 'depenses', 'remboursements', 'versements', 'entrees_ouverture', 'commissions', 'vendeurs'];
  const res = await Promise.all(tables.map((t) => sb.from(t).select('*')));
  const d = {};
  tables.forEach((t, i) => { if (res[i].error) toast('Erreur ' + t + ' : ' + res[i].error.message); d[t] = res[i].data || []; });
  for (const t of ['ventes', 'depenses', 'versements', 'entrees_ouverture', 'commissions']) for (const r of d[t]) for (const k of Object.keys(r)) if (['montant', 'montant_total', 'pourcentage', 'montant_echeance', 'closer_pourcentage', 'setter_pourcentage'].includes(k) && r[k] != null) r[k] = Number(r[k]);
  d.formations.sort((a, b) => a.nom.localeCompare(b.nom));
  ETAT.d = d;
  const email = (ETAT.moi.email || '').toLowerCase();
  ETAT.profil = d.profils.find((p) => p.email.toLowerCase() === email) || { email, nom: email, role: 'partenaire' };
  $('#moi-nom').textContent = ETAT.profil.nom;
  $('#moi-role').textContent = { admin: 'Administrateur', etendu: 'Accès étendu', partenaire: 'Partenaire' }[ETAT.profil.role];
  $('#deconnexion').onclick = () => sb.auth.signOut();
}

// ---------- Navigation ----------
const PAGES = [
  ['saisie', 'Saisie centrale', true, pageSaisie],
  ['formations', 'Mes formations', false, pageFormations],
  ['rapport', 'Rapport global', false, pageRapport],
  ['acces', 'Vérification accès', true, pageAcces],
  ['commissions', 'Commissions', true, pageCommissions],
];
function afficher() {
  const pages = PAGES.filter((p) => !p[2] || estAdmin());
  let id = location.hash.slice(1).split('/')[0] || pages[0][0];
  if (!pages.find((p) => p[0] === id)) id = pages[0][0];
  $('#nav').innerHTML = pages.map((p) => `<a href="#${p[0]}" class="${p[0] === id ? 'actif' : ''}">${p[1]}</a>`).join('');
  pages.find((p) => p[0] === id)[3]($('#page'));
}
const formation = (id) => ETAT.d.formations.find((f) => f.id === id);
const optionsFormations = (vide = 'Choisir une formation') => `<option value="">${vide}</option>` + ETAT.d.formations.filter((f) => f.active).map((f) => `<option value="${f.id}">${esc(f.nom)}</option>`).join('');

async function televerser(fichier, fid) {
  const nom = Date.now() + '-' + fichier.name.normalize('NFD').replace(/[^\w.-]+/g, '_');
  const chemin = fid + '/' + nom;
  const { error } = await sb.storage.from('justificatifs').upload(chemin, fichier, { contentType: fichier.type || undefined });
  if (error) throw new Error('Envoi du fichier : ' + error.message);
  return 'stockage:' + chemin;
}
async function ouvrirJustif(lien) {
  if (!lien) return;
  if (!lien.startsWith('stockage:')) return window.open(lien, '_blank');
  const { data, error } = await sb.storage.from('justificatifs').createSignedUrl(lien.slice(9), 300);
  if (error) return toast(error.message);
  window.open(data.signedUrl, '_blank');
}
window.ouvrirJustif = ouvrirJustif;

// ---------- Saisie centrale ----------
function pageSaisie(el) {
  const onglet = location.hash.split('/')[1] || 'vente';
  const O = [['vente', 'Vente'], ['depense', 'Dépense'], ['remboursement', 'Remboursement'], ['versement', 'Versement'], ['formation', 'Formation']];
  el.innerHTML = `<div class="entete"><div><h1>Saisie centrale</h1><p class="gris">Enregistrez les opérations de l'entreprise</p></div></div>
  <div class="onglets">${O.map((o) => `<button data-o="${o[0]}" class="${o[0] === onglet ? 'actif' : ''}">${o[1]}</button>`).join('')}</div>
  <div class="carte" id="formulaire"></div>`;
  el.querySelectorAll('.onglets button').forEach((b) => (b.onclick = () => (location.hash = 'saisie/' + b.dataset.o)));
  ({ vente: fVente, depense: fDepense, remboursement: fRemb, versement: fVersement, formation: fFormation })[onglet]($('#formulaire'));
}
const optVendeurs = () => '<option value="">Aucun</option>' + ETAT.d.vendeurs.map((v) => `<option value="${esc(v.nom)}">${esc(v.nom)}</option>`).join('') + '<option value="__nouveau">+ Nouveau</option>';

function fVente(el) {
  el.innerHTML = `<h2>Enregistrer une vente</h2><form id="f">
  <label>Formation<select name="formation_id" required>${optionsFormations()}</select></label>
  <div class="ligne"><label>Montant (€)<input name="montant" type="number" step="0.01" min="0" required></label>
  <label>Date de la vente<input name="date_vente" type="date" value="${auj()}" required></label></div>
  <label>Nombre d'échéances (paiement client)<select name="nb"><option value="1">Paiement comptant (1x)</option>${[2, 3, 4, 6, 12].map((n) => `<option value="${n}">${n} fois</option>`).join('')}</select></label>
  <div class="ligne"><label>Nom du client<input name="client_nom"></label><label>Email du client<input name="client_email" type="email"></label></div>
  <div class="ligne"><label>Closer (10%)<select name="closer">${optVendeurs()}</select></label><label>Setter (5%)<select name="setter">${optVendeurs()}</select></label></div>
  <button class="btn noir">Enregistrer la vente</button></form>`;
  el.querySelectorAll('select[name=closer],select[name=setter]').forEach((s) => (s.onchange = async () => {
    if (s.value !== '__nouveau') return;
    const nom = prompt('Nom du nouveau vendeur ?'); if (!nom) return (s.value = '');
    const { error } = await sb.from('vendeurs').insert({ nom }); if (error) return toast(error.message);
    await chargerTout(); fVente(el); toast('Vendeur ajouté');
  }));
  $('#f', el).onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const fo = formation(f.formation_id); const n = +f.nb; const montant = Number(f.montant);
    const part = C.r2(montant / n);
    const echeances = Array.from({ length: n }, (_, i) => { const dp = ajouteMois(f.date_vente, i); return { numero: i + 1, date_prevue: dp, mois: dp.slice(0, 7), montant: i === n - 1 ? C.r2(montant - part * (n - 1)) : part, montant_encaisse: null, statut: 'en_attente', date_validation: null, mode_paiement: null }; });
    const vente = { formation_id: fo.id, montant, date_vente: f.date_vente, client_nom: f.client_nom, client_email: f.client_email, statut: 'active', nb_echeances: n, echeances, closer_nom: f.closer || '', closer_pourcentage: 10, setter_nom: f.setter || '', setter_pourcentage: 5, repartition_figee: fo.repartition };
    const { data, error } = await sb.from('ventes').insert(vente).select().single(); if (error) return toast(error.message);
    const coms = [['closer', f.closer, 10], ['setter', f.setter, 5]].filter((x) => x[1]).map(([role, nom, pct]) => ({
      vente_id: data.id, formation_id: fo.id, personne_nom: nom, role, pourcentage: pct, montant_total: C.r2(montant * pct / 100), nb_echeances: n,
      montant_echeance: C.r2(montant * pct / 100 / n), date_vente: f.date_vente, jour_echeance: +f.date_vente.slice(8, 10),
      echeances: echeances.map((x) => ({ numero: x.numero, date_prevue: x.date_prevue, mois: x.mois, montant: C.r2(x.montant * pct / 100), statut: 'en_attente', date_validation: null, mode_paiement: null })),
    }));
    if (coms.length) { const r = await sb.from('commissions').insert(coms); if (r.error) toast(r.error.message); }
    await chargerTout(); toast('Vente enregistrée'); fVente(el);
  };
}

function fDepense(el) {
  el.innerHTML = `<h2>Enregistrer une dépense</h2><form id="f">
  <label>Formation<select name="formation_id" required>${optionsFormations()}</select></label>
  <label>Payé par (remboursé en plus de la part de bénéfice)<select name="payeur"><option value="">Emired School</option></select></label>
  <div class="ligne"><label>Montant (€)<input name="montant" type="number" step="0.01" min="0" required></label><label>Date<input name="date_depense" type="date" value="${auj()}" required></label></div>
  <label>Catégorie<select name="categorie" required><option value="">Catégorie</option>${['Publicité', 'Outils', 'Sous-traitance', 'Hébergement', 'Autre'].map((c) => `<option>${c}</option>`).join('')}</select></label>
  <label>Description<textarea name="description"></textarea></label>
  <label>Justificatif (PDF ou image)<input name="fichier" type="file" accept="application/pdf,image/*"></label>
  <button class="btn noir">Enregistrer la dépense</button></form>`;
  const selF = $('select[name=formation_id]', el), selP = $('select[name=payeur]', el);
  selF.onchange = () => { const fo = formation(selF.value); selP.innerHTML = '<option value="">Emired School</option>' + (fo?.repartition || []).map((p) => `<option value="${esc(p.email)}">${esc(p.nom)} (${esc(p.email)})</option>`).join(''); };
  $('#f', el).onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(e.target); const f = Object.fromEntries(fd);
    const btn = $('button', e.target); btn.disabled = true;
    try {
      let justificatif = null; const fichier = fd.get('fichier'); if (fichier && fichier.size) justificatif = await televerser(fichier, f.formation_id);
      const { error } = await sb.from('depenses').insert({ formation_id: f.formation_id, montant: Number(f.montant), date_depense: f.date_depense, categorie: f.categorie, description: f.description, payeur: f.payeur || null, justificatif });
      if (error) throw error; await chargerTout(); toast('Dépense enregistrée'); fDepense(el);
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
}

function fRemb(el) {
  el.innerHTML = `<h2>Enregistrer un remboursement</h2><p class="gris">Le client est remboursé : la vente ne compte plus dans l'encaissé, et les parts de chacun sont recalculées. Ça ne crée ni dépense ni vente négative.</p><form id="f">
  <label>Formation<select name="formation_id" required>${optionsFormations()}</select></label>
  <label>Vente à rembourser<select name="vente_id" required><option value="">Sélectionner la vente</option></select></label>
  <label>Date du remboursement<input name="date" type="date" value="${auj()}" required></label>
  <button class="btn noir">Confirmer le remboursement</button></form>`;
  const selF = $('select[name=formation_id]', el), selV = $('select[name=vente_id]', el);
  selF.onchange = () => { selV.innerHTML = '<option value="">Sélectionner la vente</option>' + ETAT.d.ventes.filter((v) => v.formation_id === selF.value && v.statut !== 'remboursee').sort((a, b) => b.date_vente.localeCompare(a.date_vente)).map((v) => `<option value="${v.id}">${esc(v.client_nom)} — ${eur(v.montant)} — ${v.date_vente}</option>`).join(''); };
  $('#f', el).onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const v = ETAT.d.ventes.find((x) => x.id === f.vente_id); if (!confirm(`Rembourser ${v.client_nom} (${eur(v.montant)}) ?`)) return;
    const encaisse = C.echeancesValidees(v).reduce((s, x) => s + Number(x.montant_encaisse ?? x.montant), 0);
    const reprises = (v.repartition_figee || formation(v.formation_id).repartition).map((p) => ({ nom: p.nom, email: p.email, pourcentage: p.pourcentage }));
    let r = await sb.from('remboursements').insert({ formation_id: f.formation_id, vente_id: v.id, date_remboursement: f.date, montant: C.r2(encaisse), reprises }); if (r.error) return toast(r.error.message);
    r = await sb.from('ventes').update({ statut: 'remboursee' }).eq('id', v.id); if (r.error) return toast(r.error.message);
    await chargerTout(); toast('Remboursement enregistré'); fRemb(el);
  };
}

function fVersement(el) {
  el.innerHTML = `<h2>Enregistrer un versement</h2><form id="f">
  <label>Formation<select name="formation_id" required>${optionsFormations()}</select></label>
  <label>Partenaire<select name="partenaire_email" required><option value="">Choisir un partenaire</option></select></label>
  <div class="ligne"><label>Montant (€)<input name="montant" type="number" step="0.01" min="0" required></label><label>Date<input name="date_versement" type="date" value="${auj()}" required></label></div>
  <label>Heure<input name="heure" type="time" value="${new Date().toTimeString().slice(0, 5)}"></label>
  <label>Preuve de virement (obligatoire)<input name="fichier" type="file" accept="application/pdf,image/*" required></label>
  <button class="btn noir">Enregistrer le versement</button></form>`;
  const selF = $('select[name=formation_id]', el), selP = $('select[name=partenaire_email]', el);
  selF.onchange = () => { const fo = formation(selF.value); selP.innerHTML = '<option value="">Choisir un partenaire</option>' + (fo?.repartition || []).map((p) => `<option value="${esc(p.email)}">${esc(p.nom)} (${esc(p.email)})</option>`).join(''); };
  $('#f', el).onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(e.target); const f = Object.fromEntries(fd); const btn = $('button', e.target); btn.disabled = true;
    try {
      const preuve = await televerser(fd.get('fichier'), f.formation_id);
      const p = formation(f.formation_id).repartition.find((x) => x.email === f.partenaire_email);
      const { error } = await sb.from('versements').insert({ formation_id: f.formation_id, partenaire_email: f.partenaire_email, partenaire_nom: p?.nom, montant: Number(f.montant), date_versement: f.date_versement, heure: f.heure, preuve });
      if (error) throw error; await chargerTout(); toast('Versement enregistré'); fVersement(el);
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
}

function fFormation(el, existante) {
  const fo = existante || { nom: '', logo: '', repartition: [] };
  el.innerHTML = `<h2>${existante ? 'Modifier la formation' : 'Créer une formation'}</h2><form id="f">
  <label>Nom de la formation<input name="nom" value="${esc(fo.nom)}" required></label>
  <label>Logo (adresse d'une image, optionnel)<input name="logo" value="${esc(fo.logo || '')}"></label>
  <h2>Partenaires et répartition</h2><div id="parts"></div><p class="total" id="tot"></p>
  <button type="button" class="btn" id="ajout">Ajouter un partenaire</button><br><br>
  <button class="btn noir">${existante ? 'Enregistrer' : 'Créer la formation'}</button></form>`;
  const parts = $('#parts', el); const lignes = fo.repartition.length ? fo.repartition.map((p) => ({ ...p })) : [{ nom: '', email: '', pourcentage: '' }];
  const dessine = () => {
    parts.innerHTML = lignes.map((p, i) => `<div class="ligne3"><label>Nom<input data-i="${i}" data-k="nom" value="${esc(p.nom)}" required></label><label>Email<input data-i="${i}" data-k="email" type="email" value="${esc(p.email)}" required></label><label>%<input data-i="${i}" data-k="pourcentage" type="number" step="0.1" value="${p.pourcentage}" required></label><button type="button" class="btn petit rouge" data-x="${i}" style="margin-bottom:12px">✕</button></div>`).join('');
    const t = lignes.reduce((s, p) => s + (Number(p.pourcentage) || 0), 0); $('#tot', el).textContent = 'Total : ' + C.r2(t) + ' %'; $('#tot', el).className = 'total ' + (Math.abs(t - 100) < 0.01 ? 'vert' : 'rouge');
    parts.querySelectorAll('input').forEach((inp) => (inp.oninput = () => { lignes[inp.dataset.i][inp.dataset.k] = inp.value; const t2 = lignes.reduce((s, p) => s + (Number(p.pourcentage) || 0), 0); $('#tot', el).textContent = 'Total : ' + C.r2(t2) + ' %'; $('#tot', el).className = 'total ' + (Math.abs(t2 - 100) < 0.01 ? 'vert' : 'rouge'); }));
    parts.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => { lignes.splice(+b.dataset.x, 1); dessine(); }));
  };
  dessine(); $('#ajout', el).onclick = () => { lignes.push({ nom: '', email: '', pourcentage: '' }); dessine(); };
  $('#f', el).onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const rep = lignes.map((p) => ({ nom: p.nom.trim(), email: p.email.trim().toLowerCase(), pourcentage: Number(p.pourcentage) }));
    if (Math.abs(rep.reduce((s, p) => s + p.pourcentage, 0) - 100) > 0.01) return toast('Le total doit faire 100 %');
    const ligne = { nom: f.nom.trim(), logo: f.logo || null, repartition: rep, membres: rep.map((p) => p.email) };
    const r = existante ? await sb.from('formations').update(ligne).eq('id', existante.id) : await sb.from('formations').insert(ligne);
    if (r.error) return toast(r.error.message);
    const nouveaux = rep.filter((p) => !ETAT.d.profils.find((x) => x.email.toLowerCase() === p.email)).map((p) => ({ email: p.email, nom: p.nom, role: 'partenaire' }));
    if (nouveaux.length) await sb.from('profils').insert(nouveaux);
    await chargerTout(); toast('Formation enregistrée'); location.hash = 'formations/' + (existante?.id || '');
  };
}

// ---------- Mes formations ----------
function pageFormations(el) {
  const id = location.hash.split('/')[1];
  if (id && formation(id)) return detailFormation(el, formation(id));
  el.innerHTML = `<div class="entete"><div><h1>Mes formations</h1><p class="gris">Consultez les détails de chaque formation</p></div></div>
  <div class="grille">${ETAT.d.formations.map((f) => `<div class="carte forma" data-id="${f.id}">${f.logo ? `<img src="${esc(f.logo)}" alt="">` : ''}<h2>${esc(f.nom)}</h2><span class="gris">${f.repartition.length} partenaires</span>
  <div class="pastilles">${f.repartition.map((p) => `<span class="pastille">${esc(p.nom)} · ${p.pourcentage}%</span>`).join('')}</div></div>`).join('') || '<p class="gris">Aucune formation visible.</p>'}</div>`;
  el.querySelectorAll('.forma').forEach((c) => (c.onclick = () => (location.hash = 'formations/' + c.dataset.id)));
}
function detailFormation(el, f) {
  const d = ETAT.d; const tout = C.totauxFormation(f.id, d, { type: 'tout' });
  const ventes = d.ventes.filter((v) => v.formation_id === f.id).sort((a, b) => b.date_vente.localeCompare(a.date_vente));
  const deps = d.depenses.filter((x) => x.formation_id === f.id).sort((a, b) => b.date_depense.localeCompare(a.date_depense));
  const encV = (v) => C.echeancesValidees(v).reduce((s, x) => s + Number(x.montant_encaisse ?? x.montant), 0);
  el.innerHTML = `<div class="entete"><div><a href="#formations" class="gris">← Mes formations</a><h1>${esc(f.nom)}</h1>
  <div class="pastilles">${f.repartition.map((p) => `<span class="pastille">${esc(p.nom)} · ${p.pourcentage}%</span>`).join('')}</div></div>
  ${estAdmin() ? '<button class="btn" id="modif">Modifier</button>' : ''}</div>
  <div class="kpis"><div class="kpi"><span>Encaissé (total)</span><b>${eur(tout.ca)}</b></div><div class="kpi"><span>Dépenses (total)</span><b class="rouge">${eur(tout.depenses)}</b></div><div class="kpi"><span>Net (après commissions ${eur(tout.commissions)})</span><b class="${tout.net >= 0 ? 'vert' : 'rouge'}">${eur(tout.net)}</b></div></div>
  <div class="carte"><h2>Ventes (${ventes.length})</h2><div class="tableau"><table><tr><th>Date</th><th>Client</th><th class="n">Montant</th><th>Éch.</th><th class="n">Encaissé</th><th>Vendeur</th><th></th></tr>
  ${ventes.map((v) => `<tr><td>${v.date_vente}</td><td>${esc(v.client_nom)}${v.statut === 'remboursee' ? ' <span class="badge att">remboursée</span>' : ''}</td><td class="n">${eur(v.montant)}</td><td>${v.nb_echeances}x</td><td class="n">${eur(encV(v))}</td><td>${esc([v.closer_nom, v.setter_nom].filter(Boolean).join(', '))}</td><td class="n">${estAdmin() ? `<button class="btn petit rouge" data-sv="${v.id}">Supprimer</button>` : ''}</td></tr>`).join('')}</table></div></div>
  <div class="carte"><h2>Dépenses (${deps.length})</h2><div class="tableau"><table><tr><th>Date</th><th>Catégorie</th><th>Description</th><th>Payé par</th><th class="n">Montant</th><th></th></tr>
  ${deps.map((x) => `<tr><td>${x.date_depense}</td><td>${esc(x.categorie)}</td><td>${esc(x.description)}</td><td>${esc(x.payeur || 'Emired School')}</td><td class="n">${eur(x.montant)}</td><td class="n">${x.justificatif ? `<button class="btn petit" data-j="${esc(x.justificatif)}">Justificatif</button>` : ''} ${estAdmin() ? `<button class="btn petit rouge" data-sd="${x.id}">✕</button>` : ''}</td></tr>`).join('')}</table></div></div>`;
  if (estAdmin()) $('#modif', el).onclick = () => { el.innerHTML = '<div class="carte" id="ff"></div>'; fFormation($('#ff'), f); };
  el.querySelectorAll('[data-j]').forEach((b) => (b.onclick = () => ouvrirJustif(b.dataset.j)));
  el.querySelectorAll('[data-sd]').forEach((b) => (b.onclick = async () => { if (!confirm('Supprimer cette dépense ?')) return; const r = await sb.from('depenses').delete().eq('id', b.dataset.sd); if (r.error) return toast(r.error.message); await chargerTout(); detailFormation(el, formation(f.id)); toast('Dépense supprimée'); }));
  el.querySelectorAll('[data-sv]').forEach((b) => (b.onclick = async () => { if (!confirm('Supprimer cette vente (et ses commissions) ?')) return; await sb.from('commissions').delete().eq('vente_id', b.dataset.sv); await sb.from('remboursements').delete().eq('vente_id', b.dataset.sv); const r = await sb.from('ventes').delete().eq('id', b.dataset.sv); if (r.error) return toast(r.error.message); await chargerTout(); detailFormation(el, formation(f.id)); toast('Vente supprimée'); }));
}

// ---------- Rapport global ----------
function tousLesMois(d) {
  const s = new Set([moisCourant()]);
  d.ventes.forEach((v) => (v.echeances || []).forEach((e) => s.add(e.mois || C.moisDe(e.date_prevue))));
  d.depenses.forEach((x) => s.add(C.moisDe(x.date_depense)));
  return [...s].filter(Boolean).sort().reverse();
}
function pageRapport(el) {
  const d = ETAT.d; const st = pageRapport.st || (pageRapport.st = { type: 'mois', valeur: moisCourant() });
  const mois = tousLesMois(d); const annees = [...new Set(mois.map((m) => m.slice(0, 4)))];
  const periode = st.type === 'tout' ? { type: 'tout' } : st;
  const lignes = d.formations.map((f) => ({ f, t: C.totauxFormation(f.id, d, periode) }));
  const ca = lignes.reduce((s, l) => s + l.t.ca, 0), dep = lignes.reduce((s, l) => s + l.t.depenses, 0), netD = lignes.reduce((s, l) => s + Math.max(0, l.t.net), 0);
  const titre = st.type === 'mois' ? nomMois(st.valeur) : st.type === 'annee' ? 'Année ' + st.valeur : 'Depuis le début';
  const soldes = C.soldes(d).sort((a, b) => b.solde - a.solde);
  el.innerHTML = `<div class="entete"><div><h1>Rapport global</h1><p class="gris">Vue agrégée de toutes les formations</p></div>
  <div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap"><label style="margin:0">Type de période<select id="pt"><option value="mois">Mois</option><option value="annee">Année</option><option value="tout">Tout</option></select></label>
  ${st.type === 'tout' ? '' : `<label style="margin:0">${st.type === 'mois' ? 'Mois' : 'Année'}<select id="pv">${(st.type === 'mois' ? mois.map((m) => `<option value="${m}">${nomMois(m)}</option>`) : annees.map((a) => `<option>${a}</option>`)).join('')}</select></label>`}
  <button class="btn" id="envoyer">Envoyer</button></div></div>
  <div class="kpis"><div class="kpi"><span>CA total</span><b>${eur(ca)}</b></div><div class="kpi"><span>Dépenses totales</span><b class="rouge">${eur(dep)}</b></div><div class="kpi"><span>Net distribué</span><b class="vert">${eur(netD)}</b></div></div>
  <div class="carte"><h2>Par formation — ${titre}</h2>${lignes.map(({ f, t }) => `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px 0;border-bottom:1px solid #f1f2f4"><b>${esc(f.nom)}</b><span>Ventes : ${eur(t.ca)} · <span class="rouge">Dépenses : ${eur(t.depenses)}</span> · <b>Net : ${eur(t.net)}</b></span></div>`).join('')}</div>
  <div class="carte"><h2>Soldes globaux par partenaire (cumul total)</h2><div class="tableau"><table><tr><th>Partenaire</th><th class="n">Total gagné</th><th class="n">Total versé</th><th class="n">Solde dû</th></tr>
  ${soldes.map((p) => `<tr><td><b>${esc(p.nom)}</b><br><span class="gris petit">${esc(p.email || p.nom)}</span></td><td class="n">${eur(p.gagne)}</td><td class="n vert">${eur(p.verse)}</td><td class="n ${p.solde > 0 ? 'orange' : 'vert'}">${eur(p.solde)}</td></tr>`).join('')}</table></div></div>`;
  $('#pt', el).value = st.type; if ($('#pv', el)) $('#pv', el).value = st.valeur;
  $('#pt', el).onchange = (e) => { st.type = e.target.value; st.valeur = st.type === 'mois' ? moisCourant() : st.type === 'annee' ? moisCourant().slice(0, 4) : ''; pageRapport(el); };
  if ($('#pv', el)) $('#pv', el).onchange = (e) => { st.valeur = e.target.value; pageRapport(el); };
  $('#envoyer', el).onclick = () => {
    const corps = `Rapport global — ${titre}\n\nCA total : ${eur(ca)}\nDépenses totales : ${eur(dep)}\nNet distribué : ${eur(netD)}\n\n` + lignes.map(({ f, t }) => `${f.nom} : ventes ${eur(t.ca)}, dépenses ${eur(t.depenses)}, net ${eur(t.net)}`).join('\n') + '\n\nSoldes (cumul) :\n' + soldes.map((p) => `${p.nom} : gagné ${eur(p.gagne)}, versé ${eur(p.verse)}, dû ${eur(p.solde)}`).join('\n');
    location.href = 'mailto:?subject=' + encodeURIComponent('Rapport compta — ' + titre) + '&body=' + encodeURIComponent(corps);
  };
}

// ---------- Vérification accès ----------
function pageAcces(el) {
  const d = ETAT.d;
  const emails = new Map(d.profils.map((p) => [p.email.toLowerCase(), p]));
  d.formations.forEach((f) => (f.repartition || []).forEach((p) => { if (!emails.has(p.email.toLowerCase())) emails.set(p.email.toLowerCase(), { email: p.email, nom: p.nom, role: 'partenaire' }); }));
  const cartes = [...emails.values()].map((p) => {
    const tout = ['admin', 'etendu'].includes(p.role);
    const vis = d.formations.filter((f) => tout || (f.membres || []).map((m) => m.toLowerCase()).includes(p.email.toLowerCase()));
    const ids = new Set(vis.map((f) => f.id)); const c = (t) => d[t].filter((x) => ids.has(x.formation_id));
    const som = (arr, k) => eur(arr.reduce((s, x) => s + Number(x[k] || 0), 0));
    return `<div class="carte"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><div><b>${esc(p.nom)}</b><br><span class="gris petit">${esc(p.email)}</span></div><span class="badge">${{ admin: 'Administrateur', etendu: 'Accès étendu', partenaire: 'Partenaire' }[p.role]}</span></div>
    <p class="petit gris" style="margin:10px 0 4px">FORMATIONS VISIBLES (${vis.length} / ${d.formations.length})</p><div class="pastilles">${vis.map((f) => `<span class="pastille">${esc(f.nom)}</span>`).join('') || '<span class="gris">Aucune</span>'}</div>
    <p class="petit" style="margin-top:10px">Ventes ${c('ventes').length} (${som(c('ventes'), 'montant')}) · Dépenses ${c('depenses').length} (${som(c('depenses'), 'montant')}) · Versements ${c('versements').length} (${som(c('versements'), 'montant')}) · Remboursements ${c('remboursements').length} · Entrées d'ouverture ${c('entrees_ouverture').length} (${som(c('entrees_ouverture'), 'montant_total')})</p>
    ${estAdmin() && p.email.toLowerCase() !== ETAT.profil.email.toLowerCase() ? `<label style="margin:8px 0 0;max-width:240px">Rôle<select data-role="${esc(p.email)}">${['admin', 'etendu', 'partenaire'].map((r) => `<option value="${r}" ${r === p.role ? 'selected' : ''}>${{ admin: 'Administrateur', etendu: 'Accès étendu (voit tout)', partenaire: 'Partenaire (ses formations)' }[r]}</option>`).join('')}</select></label>` : ''}</div>`;
  }).join('');
  const aRapatrier = d.depenses.filter((x) => x.justificatif && !x.justificatif.startsWith('stockage:')).length + d.formations.filter((f) => f.logo && /base44/.test(f.logo)).length;
  el.innerHTML = `<div class="entete"><div><h1>Vérification des accès</h1><p class="gris">Les administrateurs voient tout et sont les seuls à pouvoir saisir. L'accès étendu voit tout sans saisir. Les partenaires ne voient que les formations où leur email est listé. La règle est appliquée par la base de données elle-même.</p></div></div>
  ${aRapatrier ? `<div class="carte"><h2>Justificatifs encore chez Base44 : ${aRapatrier}</h2><p class="gris">À rapatrier dans notre stockage avant de résilier Base44.</p><button class="btn" id="rapatrier">Rapatrier les justificatifs</button> <span id="prog" class="gris"></span></div>` : ''}
  ${cartes}`;
  el.querySelectorAll('[data-role]').forEach((s) => (s.onchange = async () => { const r = await sb.from('profils').upsert({ email: s.dataset.role, nom: emails.get(s.dataset.role.toLowerCase()).nom, role: s.value }); if (r.error) return toast(r.error.message); await chargerTout(); toast('Rôle modifié'); pageAcces(el); }));
  if ($('#rapatrier', el)) $('#rapatrier', el).onclick = () => rapatrier(el);
}
async function rapatrier(el) {
  const d = ETAT.d; const prog = $('#prog', el); let ok = 0, ko = 0;
  const todo = d.depenses.filter((x) => x.justificatif && !x.justificatif.startsWith('stockage:'));
  for (const x of todo) {
    try {
      const rep = await fetch(x.justificatif); if (!rep.ok) throw new Error(rep.status);
      const blob = await rep.blob(); const nom = decodeURIComponent(x.justificatif.split('/').pop().split('?')[0]);
      const lien = await televerser(new File([blob], nom, { type: blob.type }), x.formation_id);
      const r = await sb.from('depenses').update({ justificatif: lien }).eq('id', x.id); if (r.error) throw r.error; ok++;
    } catch (e) { ko++; console.warn('justificatif', x.id, e); }
    prog.textContent = `${ok} rapatriés, ${ko} en échec, sur ${todo.length}`;
  }
  for (const f of d.formations.filter((f) => f.logo && /base44/.test(f.logo))) {
    try { const blob = await (await fetch(f.logo)).blob(); const ext = (f.logo.split('.').pop() || 'png').split('?')[0]; const chemin = f.id + '/logo.' + ext;
      await sb.storage.from('justificatifs').upload(chemin, blob, { upsert: true, contentType: blob.type });
      const { data } = await sb.storage.from('justificatifs').createSignedUrl(chemin, 60 * 60 * 24 * 365 * 5);
      await sb.from('formations').update({ logo: data.signedUrl }).eq('id', f.id); } catch (e) { console.warn('logo', e); }
  }
  await chargerTout(); toast(`Terminé : ${ok} rapatriés, ${ko} en échec`); pageAcces(el);
}

// ---------- Commissions & paiements ----------
function pageCommissions(el) {
  const d = ETAT.d; const st = pageCommissions.st || (pageCommissions.st = { mois: moisCourant(), vendeur: '' });
  const mois = tousLesMois(d);
  const nomF = (id) => formation(id)?.nom || '';
  const venteDe = (id) => d.ventes.find((v) => v.id === id) || {};
  const coms = []; d.commissions.forEach((c) => (c.echeances || []).forEach((e, i) => { if ((e.mois || C.moisDe(e.date_prevue)) === st.mois && (!st.vendeur || c.personne_nom === st.vendeur)) coms.push({ c, e, i }); }));
  const pays = []; d.ventes.filter((v) => v.statut !== 'remboursee').forEach((v) => (v.echeances || []).forEach((e, i) => { if ((e.mois || C.moisDe(e.date_prevue)) === st.mois) pays.push({ v, e, i }); }));
  const s = (arr, f) => arr.reduce((t, x) => t + f(x), 0);
  const cDu = s(coms, (x) => x.e.montant), cVal = s(coms.filter((x) => x.e.statut === 'valide'), (x) => x.e.montant);
  const pDu = s(pays, (x) => x.e.montant), pEnc = s(pays.filter((x) => x.e.statut === 'valide'), (x) => Number(x.e.montant_encaisse ?? x.e.montant)), pFrais = s(pays.filter((x) => x.e.statut === 'valide'), (x) => x.e.montant - Number(x.e.montant_encaisse ?? x.e.montant));
  const modes = (v) => ['Virement', 'Carte', 'Espèces', 'Autre'].map((m) => `<option ${m === v ? 'selected' : ''}>${m}</option>`).join('');
  el.innerHTML = `<div class="entete"><div><h1>Commissions & paiements</h1><p class="gris">Compta mensuelle : validez chaque échéance sur son mois dû.</p></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><label style="margin:0">Mois<select id="cm">${mois.map((m) => `<option value="${m}">${nomMois(m)}</option>`).join('')}</select></label>
  <label style="margin:0">Vendeur (commissions)<select id="cv"><option value="">Toute l'équipe</option>${d.vendeurs.map((v) => `<option>${esc(v.nom)}</option>`).join('')}</select></label></div></div>
  <div class="carte"><h2>Commissions closers/setters</h2><p>Dû : <b>${eur(cDu)}</b> · Validé : <b class="vert">${eur(cVal)}</b> · En attente : <b class="orange">${eur(cDu - cVal)}</b></p>
  <div class="tableau"><table><tr><th>Date vente</th><th>Formation</th><th>Client</th><th class="n">Montant</th><th>Éch.</th><th>Vendeur</th><th class="n">Commission</th><th>Mode</th><th></th></tr>
  ${coms.map(({ c, e, i }) => { const v = venteDe(c.vente_id); return `<tr><td>${c.date_vente}</td><td>${esc(nomF(c.formation_id))}</td><td>${esc(v.client_nom)}<br><span class="gris petit">${esc(v.client_email)}</span></td><td class="n">${eur(v.montant)}</td><td>${c.nb_echeances}x</td><td>${esc(c.personne_nom)} <span class="gris">(${c.role})</span></td><td class="n">${eur(e.montant)}</td>
  <td>${e.statut === 'valide' ? esc(e.mode_paiement) : `<select class="mini" data-cm="${c.id}:${i}">${modes('Virement')}</select>`}</td><td>${e.statut === 'valide' ? `<span class="badge ok">Validé ${e.date_validation || ''}</span>` : `<button class="btn petit" data-cvv="${c.id}:${i}">Valider</button>`}</td></tr>`; }).join('') || '<tr><td colspan="9" class="gris">Rien ce mois-ci.</td></tr>'}</table></div></div>
  <div class="carte"><h2>Paiements clients (récurrence x2/x3…)</h2><p>Dû : <b>${eur(pDu)}</b> · Encaissé : <b class="vert">${eur(pEnc)}</b> · Frais : <b>${eur(pFrais)}</b> · En attente : <b class="orange">${eur(s(pays.filter((x) => x.e.statut !== 'valide'), (x) => x.e.montant))}</b></p>
  <div class="tableau"><table><tr><th>Date vente</th><th>Formation</th><th>Client</th><th class="n">Vente</th><th>Éch.</th><th class="n">Échéance</th><th>Encaissé réel</th><th>Mode</th><th></th></tr>
  ${pays.map(({ v, e, i }) => `<tr><td>${v.date_vente}</td><td>${esc(nomF(v.formation_id))}</td><td>${esc(v.client_nom)}<br><span class="gris petit">${esc(v.client_email)}</span></td><td class="n">${eur(v.montant)}</td><td>${v.nb_echeances}x</td><td class="n">${eur(e.montant)}</td>
  <td>${e.statut === 'valide' ? eur(e.montant_encaisse ?? e.montant) : `<input class="mini" type="number" step="0.01" value="${e.montant}" data-pe="${v.id}:${i}">`}</td>
  <td>${e.statut === 'valide' ? esc(e.mode_paiement) : `<select class="mini" data-pm="${v.id}:${i}">${modes('Virement')}</select>`}</td>
  <td>${e.statut === 'valide' ? `<span class="badge ok">Validé ${e.date_validation || ''}</span>` : `<button class="btn petit" data-pv="${v.id}:${i}">Valider</button>`}</td></tr>`).join('') || '<tr><td colspan="9" class="gris">Rien ce mois-ci.</td></tr>'}</table></div></div>`;
  $('#cm', el).value = st.mois; $('#cv', el).value = st.vendeur;
  $('#cm', el).onchange = (e) => { st.mois = e.target.value; pageCommissions(el); };
  $('#cv', el).onchange = (e) => { st.vendeur = e.target.value; pageCommissions(el); };
  el.querySelectorAll('[data-cvv]').forEach((b) => (b.onclick = async () => {
    const [id, i] = b.dataset.cvv.split(':'); const c = d.commissions.find((x) => x.id === id); const ech = structuredClone(c.echeances);
    ech[i] = { ...ech[i], statut: 'valide', date_validation: auj(), mode_paiement: $(`[data-cm="${b.dataset.cvv}"]`, el).value };
    const r = await sb.from('commissions').update({ echeances: ech }).eq('id', id); if (r.error) return toast(r.error.message); await chargerTout(); toast('Commission validée'); pageCommissions(el);
  }));
  el.querySelectorAll('[data-pv]').forEach((b) => (b.onclick = async () => {
    const [id, i] = b.dataset.pv.split(':'); const v = d.ventes.find((x) => x.id === id); const ech = structuredClone(v.echeances);
    ech[i] = { ...ech[i], statut: 'valide', date_validation: auj(), montant_encaisse: Number($(`[data-pe="${b.dataset.pv}"]`, el).value), mode_paiement: $(`[data-pm="${b.dataset.pv}"]`, el).value };
    const r = await sb.from('ventes').update({ echeances: ech }).eq('id', id); if (r.error) return toast(r.error.message); await chargerTout(); toast('Paiement validé'); pageCommissions(el);
  }));
}

demarrer();
