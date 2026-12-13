// modules/circuits/controller.js
const { pool } = require('../../config/db');

// GET /api/circuits - Liste tous les circuits
async function getAllCircuits(req, res) {
  try {
    const result = await pool.query(`
      SELECT c.*, d.nom AS destination_nom
      FROM circuit c
      JOIN destination d ON d.id = 1
      ORDER BY c.duree_jours, c.nom
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Erreur getAllCircuits :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// GET /api/circuits/:id - Détail d'un circuit avec jours et éléments
async function getCircuitById(req, res) {
  try {
    const { id } = req.params;
    const circuitResult = await pool.query('SELECT * FROM circuit WHERE id = $1', [id]);
    if (circuitResult.rows.length === 0) return res.status(404).json({ error: 'Circuit non trouvé' });

    const joursResult = await pool.query('SELECT * FROM jour_circuit WHERE circuit_id = $1 ORDER BY position', [id]);
    const jours = joursResult.rows;

    for (const jour of jours) {
      const elementsResult = await pool.query(`
        SELECT 
          ej.*, 
          a.nom AS activite_nom, 
          a.duree_min AS activite_duree,
          (SELECT t.prix_vente FROM tarif t 
           WHERE t.activite_id = a.id 
             AND t.statut = 'confirme' 
             AND t.unite = 'par_adulte' 
           LIMIT 1) AS prix_vente,
          (SELECT t.prix_vente FROM tarif t 
           WHERE t.activite_id = a.id 
             AND t.statut = 'confirme' 
             AND t.unite = 'par_enfant' 
           LIMIT 1) AS prix_enfant
        FROM element_jour ej
        LEFT JOIN activite a ON ej.activite_id = a.id
        WHERE ej.jour_circuit_id = $1
        ORDER BY ej.position
      `, [jour.id]);
      jour.elements = elementsResult.rows;
    }

    res.json({ ...circuitResult.rows[0], jours });
  } catch (error) {
    console.error('Erreur getCircuitById :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// POST /api/circuits - Créer un circuit
async function createCircuit(req, res) {
  try {
    const {
      nom, description, duree_jours,
      etiquettes, rythme, profils_adaptes, jours_permutables
    } = req.body;

    if (!nom || !duree_jours) {
      return res.status(400).json({ error: 'Champs obligatoires manquants' });
    }

    const result = await pool.query(`
      INSERT INTO circuit (
        nom, description, duree_jours,
        etiquettes, rythme, profils_adaptes,
        jours_permutables, statut
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'brouillon')
      RETURNING id
    `, [
      nom, description, duree_jours,
      etiquettes, rythme || 'equilibre', profils_adaptes,
      jours_permutables || 0
    ]);

    const circuitId = result.rows[0].id;

    for (let i = 1; i <= duree_jours; i++) {
      await pool.query(`
        INSERT INTO jour_circuit (circuit_id, position, titre)
        VALUES ($1, $2, $3)
      `, [circuitId, i, `Jour ${i}`]);
    }

    res.status(201).json({ 
      message: 'Circuit créé', 
      id: circuitId 
    });
  } catch (error) {
    console.error('Erreur createCircuit :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// PUT /api/circuits/:id - Modifier un circuit
async function updateCircuit(req, res) {
  try {
    const { id } = req.params;
    const {
      nom, description, duree_jours,
      etiquettes, rythme, profils_adaptes, jours_permutables
    } = req.body;

    const result = await pool.query(`
      UPDATE circuit SET
        nom = $1, description = $2, duree_jours = $3,
        etiquettes = $4, rythme = $5, profils_adaptes = $6,
        jours_permutables = $7
      WHERE id = $8
    `, [
      nom, description, duree_jours,
      etiquettes, rythme, profils_adaptes,
      jours_permutables || 0, id
    ]);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Circuit non trouvé' });
    }

    res.json({ message: 'Circuit mis à jour' });
  } catch (error) {
    console.error('Erreur updateCircuit :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// DELETE /api/circuits/:id - Supprimer un circuit
async function deleteCircuit(req, res) {
  try {
    const { id } = req.params;
    await pool.query('DELETE FROM circuit WHERE id = $1', [id]);
    res.json({ message: 'Circuit supprimé' });
  } catch (error) {
    console.error('Erreur deleteCircuit :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// POST /api/circuits/:id/publier - Publier un circuit (avec contrôle ADM-07)
async function publierCircuit(req, res) {
  try {
    const { id } = req.params;

    const circuitsResult = await pool.query(
      'SELECT * FROM circuit WHERE id = $1',
      [id]
    );

    if (circuitsResult.rows.length === 0) {
      return res.status(404).json({ error: 'Circuit non trouvé' });
    }

    const joursResult = await pool.query(
      'SELECT * FROM jour_circuit WHERE circuit_id = $1 ORDER BY position',
      [id]
    );

    const problemes = [];

    for (const jour of joursResult.rows) {
      const elementsResult = await pool.query(`
        SELECT ej.*, a.nom AS activite_nom, a.statut_actif,
               a.duree_min AS activite_duree
        FROM element_jour ej
        LEFT JOIN activite a ON ej.activite_id = a.id
        WHERE ej.jour_circuit_id = $1
      `, [jour.id]);

      if (elementsResult.rows.length === 0) {
        problemes.push(`${jour.titre} : aucun élément`);
      }

      for (const el of elementsResult.rows) {
        if (el.type === 'activite' && el.activite_id) {
          if (!el.statut_actif) {
            problemes.push(`${jour.titre} : activité "${el.activite_nom}" désactivée`);
          }

          const tarifsResult = await pool.query(`
            SELECT id FROM tarif
            WHERE activite_id = $1 AND statut = 'confirme'
            LIMIT 1
          `, [el.activite_id]);

          if (tarifsResult.rows.length === 0) {
            problemes.push(`${jour.titre} : activité "${el.activite_nom}" sans tarif confirmé`);
          }
        }

        if (el.type === 'trajet' && (!el.duree_min || el.duree_min === 0)) {
          problemes.push(`${jour.titre} : trajet sans durée`);
        }
      }
    }

    if (problemes.length > 0) {
      return res.status(400).json({
        error: 'Le circuit ne peut pas être publié',
        problemes
      });
    }

    await pool.query(
      "UPDATE circuit SET statut = 'publie' WHERE id = $1",
      [id]
    );

    res.json({ message: 'Circuit publié avec succès' });
  } catch (error) {
    console.error('Erreur publierCircuit :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// POST /api/circuits/:id/jours/:jourId/elements - Ajouter un élément
async function ajouterElement(req, res) {
  try {
    const { jourId } = req.params;
    const {
      type, activite_id, lieu_depart_id, lieu_arrivee_id, duree_min
    } = req.body;

    if (!type || !duree_min) {
      return res.status(400).json({ error: 'Type et durée obligatoires' });
    }

    const maxPosResult = await pool.query(
      'SELECT COALESCE(MAX(position), 0) + 1 AS pos FROM element_jour WHERE jour_circuit_id = $1',
      [jourId]
    );

    const position = maxPosResult.rows[0].pos;

    const result = await pool.query(`
      INSERT INTO element_jour (
        jour_circuit_id, type, activite_id,
        lieu_depart_id, lieu_arrivee_id,
        duree_min, position
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id
    `, [
      jourId, type, activite_id || null,
      lieu_depart_id || null, lieu_arrivee_id || null,
      duree_min, position
    ]);

    res.status(201).json({ 
      message: 'Élément ajouté', 
      id: result.rows[0].id 
    });
  } catch (error) {
    console.error('Erreur ajouterElement :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// DELETE /api/circuits/elements/:elementId - Supprimer un élément
async function supprimerElement(req, res) {
  try {
    const { elementId } = req.params;
    await pool.query('DELETE FROM element_jour WHERE id = $1', [elementId]);
    res.json({ message: 'Élément supprimé' });
  } catch (error) {
    console.error('Erreur supprimerElement :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// POST /api/circuits/recherche - Proposer des circuits adaptés (Pour le mobile)
async function rechercherCircuits(req, res) {
  try {
    const { selectionnerCircuits } = require('../moteur/selecteur');
    const { calculerPrix } = require('../moteur/prix');
    const criteres = req.body;
    
    const resultatMoteur = await selectionnerCircuits(criteres);
    const { circuits, rejets } = resultatMoteur;
    
    if (!circuits || circuits.length === 0) {
      return res.status(200).json({
        message: 'Aucun circuit ne correspond exactement à vos critères',
        circuits: [],
        raison_du_refus: rejets || [],
        suggestion: 'Modifiez vos critères ou demandez un rappel sur mesure.'
      });
    }

    const reponse = await Promise.all(circuits.map(async (r) => {
      
      const elementsResult = await pool.query(`
        SELECT 
          ej.*, 
          jc.position AS jour, 
          a.nom AS activite_nom,
          (SELECT t.prix_vente FROM tarif t 
           WHERE t.activite_id = a.id 
             AND t.statut = 'confirme' 
             AND t.unite = 'par_adulte' 
           LIMIT 1) AS prix_vente,
          (SELECT t.prix_vente FROM tarif t 
           WHERE t.activite_id = a.id 
             AND t.statut = 'confirme' 
             AND t.unite = 'par_enfant' 
           LIMIT 1) AS prix_enfant,
          (SELECT t.unite FROM tarif t 
           WHERE t.activite_id = a.id 
             AND t.statut = 'confirme' 
             AND t.unite = 'par_adulte' 
           LIMIT 1) AS unite
        FROM element_jour ej
        JOIN jour_circuit jc ON ej.jour_circuit_id = jc.id
        LEFT JOIN activite a ON ej.activite_id = a.id
        WHERE jc.circuit_id = $1
        ORDER BY jc.position, ej.position
      `, [r.circuit.id]);
      
      const elements = elementsResult.rows;

      const activites = elements
        .filter(e => e.type === 'activite' && e.prix_vente)
        .map(e => ({
          nom: e.activite_nom,
          unite: e.unite,
          prix_vente: e.prix_vente,
          prix_enfant: e.prix_enfant || 0  // ✅ Vrai prix depuis la table tarif
        }));

      const calcul = calculerPrix({
        activites,
        adultes: criteres.adultes || 2,
        enfants: criteres.enfants || 0,
        agesEnfants: criteres.ages_enfants || [],
        vehicule: { prix_vente: 200000, capacite: 4 },
        fraisDossier: 20000
      });

      const raisons = [];
      if (r.criteres_matches && r.criteres_matches.envies && r.criteres_matches.envies.length > 0) {
        raisons.push(`vos envies de ${r.criteres_matches.envies.join(' et ')}`);
      }
      if (r.criteres_matches && r.criteres_matches.rythme) {
        raisons.push(`rythme ${r.criteres_matches.rythme}`);
      }
      if (r.criteres_matches && r.criteres_matches.profil) {
        raisons.push(`adapté aux ${r.criteres_matches.profil}s`);
      }

      const raisonTexte = raisons.length > 0 
        ? `Ce circuit correspond à ${raisons.join(', ')}.` 
        : "Ce circuit correspond à votre recherche.";

      return {
        id: r.circuit.id,
        nom: r.circuit.nom,
        description: r.circuit.description,
        duree_jours: r.circuit.duree_jours,
        rythme: r.circuit.rythme,
        score: r.score,
        prix_estime: calcul.total,
        raison: raisonTexte,
        elements: elements
      };
    }));

    res.json({ 
      message: `${reponse.length} circuit(s) trouvé(s)`, 
      circuits: reponse 
    });

  } catch (error) {
    console.error('Erreur rechercherCircuits :', error);
    res.status(500).json({ error: 'Erreur lors de la recherche' });
  }
}

// POST /api/circuits/recalculer - Recalculer le prix après suppression
async function recalculerPrix(req, res) {
  try {
    const { elements, adultes, enfants, ages_enfants } = req.body;
    const { calculerPrix } = require('../moteur/prix');

    // On déduplique les éléments
    const elementsUniques = Array.from(
      new Map(elements.map(e => [e.id, e])).values()
    );

    // ✅ On prépare les activités en séparant bien l'adulte et l'enfant
    const activites = elementsUniques
      .filter(e => e.type === 'activite' && e.prix_vente)
      .map(e => ({
        nom: e.activite_nom,
        unite: e.unite,
        prix_vente: e.prix_vente,
        prix_enfant: e.prix_enfant || 0  // ✅ Vrai prix enfant
      }));

    const calcul = calculerPrix({
      activites,
      adultes: adultes || 2,
      enfants: enfants || 0,
      agesEnfants: ages_enfants || [],
      vehicule: req.body.inclureVehicule ? { prix_vente: 200000, capacite: 4 } : null,
      fraisDossier: req.body.inclureFraisDossier ? 20000 : 0
    });

    res.json({ nouveau_prix: calcul.total, details: calcul.lignes });
  } catch (error) {
    console.error('Erreur recalculerPrix :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

module.exports = {
  getAllCircuits,
  getCircuitById,
  createCircuit,
  updateCircuit,
  deleteCircuit,
  publierCircuit,
  ajouterElement,
  recalculerPrix,
  supprimerElement,
  rechercherCircuits
};
