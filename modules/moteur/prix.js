// modules/moteur/prix.js
const { pool } = require('../../config/db');

/**
 * Calcule le prix total d'un séjour
 * @param {Object} params - Paramètres du séjour
 * @param {Array} params.activites - Liste des activités avec tarifs
 * @param {number} params.adultes - Nombre d'adultes
 * @param {number} params.enfants - Nombre d'enfants
 * @param {Array} params.agesEnfants - Âges des enfants
 * @param {Object} params.vehicule - Info véhicule (prix, capacité)
 * @param {number} params.fraisDossier - Frais de dossier
 * @returns {Object} Détail du calcul
 */
// modules/moteur/prix.js

function calculerPrix(params) {
  const { activites = [], adultes = 1, enfants = 0, agesEnfants = [], vehicule = null, fraisDossier = 0 } = params;

  const lignes = [];
  let total = 0;

  for (const act of activites) {
    let montant = 0;

    if (act.unite === 'par_adulte') {
      // Calcul adulte + enfant
      montant = adultes * act.prix_vente;
      if (act.prix_enfant) {
        montant += enfants * act.prix_enfant;
      }

      // ✅ APPLICATION DU PRIX MINIMAL
      if (act.prix_minimal && montant < act.prix_minimal) {
        const ancien = montant;
        montant = act.prix_minimal;
        lignes.push({
          libelle: act.nom,
          unite: 'prix_minimal_applique',
          quantite: 1,
          prix_unitaire: montant,
          montant: montant,
          detail: `Prix minimum appliqué (total calculé : ${ancien.toLocaleString()} Ar)`
        });
      } else {
        lignes.push({
          libelle: act.nom,
          unite: act.unite,
          quantite: adultes + enfants,
          prix_unitaire: act.prix_vente,
          montant: montant
        });
      }
    } else if (act.unite === 'par_groupe') {
      montant = act.prix_vente;
      lignes.push({
        libelle: act.nom,
        unite: 'par_groupe',
        quantite: 1,
        prix_unitaire: act.prix_vente,
        montant: montant
      });
    } else if (act.unite === 'par_vehicule') {
      montant = act.prix_vente;
      lignes.push({
        libelle: act.nom,
        unite: 'par_vehicule',
        quantite: 1,
        prix_unitaire: act.prix_vente,
        montant: montant
      });
    }

    total += montant;
  }

  // Véhicule
  if (vehicule) {
    const nbVehicules = Math.ceil((adultes + enfants) / vehicule.capacite);
    const montantVehicule = nbVehicules * vehicule.prix_vente;
    lignes.push({
      libelle: `Véhicule (${nbVehicules} × ${vehicule.capacite} places)`,
      unite: 'par_vehicule',
      quantite: nbVehicules,
      prix_unitaire: vehicule.prix_vente,
      montant: montantVehicule
    });
    total += montantVehicule;
  }

  // Frais de dossier
  if (fraisDossier > 0) {
    lignes.push({
      libelle: 'Frais de dossier',
      unite: 'fixe',
      quantite: 1,
      prix_unitaire: fraisDossier,
      montant: fraisDossier
    });
    total += fraisDossier;
  }

  return {
    lignes,
    total,
    nbVoyageurs: adultes + enfants,
    prixParPersonne: Math.ceil(total / (adultes + enfants) / 100) * 100,
    mention: 'Prix estimatif, sous réserve de disponibilité.'
  };
}



/**
 * Récupère les tarifs d'une activité à une date donnée
 */
async function getTarifActivite(activiteId, date) {
  const [rows] = await pool.query(`
    SELECT * FROM tarif
    WHERE activite_id = ?
      AND periode_debut <= ?
      AND periode_fin >= ?
      AND statut = 'confirme'
  `, [activiteId, date, date]);

  return rows;
}

module.exports = { calculerPrix, getTarifActivite };
