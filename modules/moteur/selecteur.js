// modules/moteur/selecteur.js
const { pool } = require('../../config/db');
const { calculerPrix } = require('./prix');

async function selectionnerCircuits(criteres) {
  const {
    nombre_jours,
    adultes = 2,
    enfants = 0,
    ages_enfants = [],
    envies = [],
    rythme,
    profil,
    budget,
    budget_type
  } = criteres;

  // ✅ CORRECTION 1 : Utiliser { rows } au lieu de [rows]
  const { rows: tousLesCircuits } = await pool.query(`SELECT * FROM circuit WHERE statut = 'publie'`);
  
  const resultats = [];
  const rejets = [];

  for (const circuit of tousLesCircuits) {
    // --- FILTRE 1 : Durée (Obligatoire) ---
    if (nombre_jours && circuit.duree_jours !== nombre_jours) {
      continue; 
    }

    // --- FILTRE 2 : Âge des enfants (Si enfants renseignés) ---
    if (ages_enfants && ages_enfants.length > 0) {
      // ✅ CORRECTION 2 : Utiliser { rows: elements }
      const { rows: elements } = await pool.query(`
        SELECT a.age_min 
        FROM element_jour ej
        JOIN jour_circuit jc ON ej.jour_circuit_id = jc.id
        JOIN activite a ON ej.activite_id = a.id
        WHERE jc.circuit_id = $1
      `, [circuit.id]);

      let compatibleAge = true;
      for (const el of elements) {
        if (el.age_min && ages_enfants.some(age => age < el.age_min)) {
          compatibleAge = false;
          break;
        }
      }
      if (!compatibleAge) continue;
    }

    // --- CALCUL DU PRIX ESTIMÉ ---
    // ✅ CORRECTION 3 : Utiliser { rows: elementsPrix }
    const { rows: elementsPrix } = await pool.query(`
      SELECT a.nom AS activite_nom, t.prix_vente, t.unite
      FROM element_jour ej
      JOIN jour_circuit jc ON ej.jour_circuit_id = jc.id
      LEFT JOIN activite a ON ej.activite_id = a.id
      LEFT JOIN tarif t ON a.id = t.activite_id AND t.statut = 'confirme' AND t.unite = 'par_adulte'
      WHERE jc.circuit_id = $1 AND ej.type = 'activite'
    `, [circuit.id]);

    const activitesPourPrix = elementsPrix
      .filter(e => e.prix_vente)
      .map(e => ({
        nom: e.activite_nom,
        unite: e.unite,
        prix_vente: e.prix_vente,
        prix_enfant: Math.round(e.prix_vente / 2)
      }));

    const calcul = calculerPrix({
      activites: activitesPourPrix,
      adultes: adultes,
      enfants: enfants,
      agesEnfants: ages_enfants,
      vehicule: { prix_vente: 200000, capacite: 4 },
      fraisDossier: 20000
    });

    const prixEstime = calcul.total;

    // --- FILTRE 3 : BUDGET (Si budget renseigné) ---
    if (criteres.budget_min !== null && criteres.budget_max !== null) {
      if (prixEstime < criteres.budget_min || prixEstime > criteres.budget_max) {
        continue; 
      }
    }

    // --- SCORING ---
    let score = 0;
    const etiquettes = (circuit.etiquettes || '').split(',');
    const profils = (circuit.profils_adaptes || '').split(',');

    if (envies && envies.length > 0) {
      for (const envie of envies) {
        if (etiquettes.includes(envie)) score += 3;
      }
    }

    if (rythme && circuit.rythme === rythme) {
      score += 2;
    }

    if (profil && profils.includes(profil)) {
      score += 1;
    }

    resultats.push({ 
      circuit, 
      score, 
      prix_estime: prixEstime,
      criteres_matches: {
        envies: envies.filter(e => etiquettes.includes(e)),
        rythme: (rythme && circuit.rythme === rythme) ? rythme : null,
        profil: (profil && profils.includes(profil)) ? profil : null
      }
    });
  }

  resultats.sort((a, b) => b.score - a.score);
  
  return {
    circuits: resultats.slice(0, 5),
    rejets: rejets
  };
}

module.exports = { selectionnerCircuits };
