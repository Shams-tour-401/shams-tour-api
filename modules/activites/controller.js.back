// modules/activites/controller.js
const { pool } = require('../../config/db');

// GET /api/activites - Liste toutes les activités
async function getAllActivites(req, res) {
  try {
    const result = await pool.query(`
      SELECT 
        a.*, 
        l.nom AS lieu_nom,
        (
          SELECT t.prix_vente 
          FROM tarif t 
          WHERE t.activite_id = a.id 
            AND LOWER(t.unite) IN ('par adulte', 'adulte', 'par_adulte')
          LIMIT 1
        ) AS prix_vente,
        (
          SELECT t.prix_vente 
          FROM tarif t 
          WHERE t.activite_id = a.id 
            AND LOWER(t.unite) IN ('par enfant', 'enfant', 'par_enfant')
          LIMIT 1
        ) AS prix_enfant
      FROM activite a
      JOIN lieu l ON a.lieu_id = l.id
      WHERE a.statut_actif = 1
      ORDER BY a.nom
    `);

    const activites = result.rows;

    for (const act of activites) {
      const photoResult = await pool.query(
        'SELECT fichier FROM photo WHERE activite_id = $1', 
        [act.id]
      );
      act.photos_urls = photoResult.rows.map(p => p.fichier);
    }

    res.json(activites);
  } catch (error) {
    console.error('Erreur getAllActivites :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// GET /api/activites/:id - Détail d'une activité
async function getActiviteById(req, res) {
  try {
    const { id } = req.params;
    
    const result = await pool.query(`
      SELECT 
        a.*, 
        l.nom AS lieu_nom,
        (
          SELECT t.prix_vente FROM tarif t 
          WHERE t.activite_id = a.id AND LOWER(t.unite) IN ('par adulte', 'adulte', 'par_adulte') 
          LIMIT 1
        ) AS prix_vente,
        (
          SELECT t.prix_vente FROM tarif t 
          WHERE t.activite_id = a.id AND LOWER(t.unite) IN ('par enfant', 'enfant', 'par_enfant') 
          LIMIT 1
        ) AS prix_enfant
      FROM activite a
      JOIN lieu l ON a.lieu_id = l.id
      WHERE a.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Activité non trouvée' });
    }

    const activite = result.rows[0];

    // ✅ RÉCUPÉRATION DES PHOTOS (ajouté ici !)
    const photoResult = await pool.query(
      'SELECT fichier FROM photo WHERE activite_id = $1', 
      [id]
    );
    activite.photos_urls = photoResult.rows.map(p => p.fichier);

    // On récupère aussi la liste complète des tarifs
    const tarifsResult = await pool.query(
      'SELECT * FROM tarif WHERE activite_id = $1',
      [id]
    );

    res.json({ 
      ...activite, 
      tarifs: tarifsResult.rows 
    });
  } catch (error) {
    console.error('Erreur getActiviteById :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// POST /api/activites - Créer une activité
async function createActivite(req, res) {
  try {
    const {
      nom, description, categorie, lieu_id, duree_min,
      creneaux, plage_debut, plage_fin,
      age_min, age_max, effectif_min, effectif_max,
      dependance_meteo, inclus, non_inclus, prix_minimal 
    } = req.body;

    if (!nom || !lieu_id || !duree_min) {
      return res.status(400).json({ error: 'Champs obligatoires manquants' });
    }

    const result = await pool.query(`
      INSERT INTO activite (
        nom, description, categorie, lieu_id, duree_min,
        creneaux, plage_debut, plage_fin,
        age_min, age_max, effectif_min, effectif_max,
        dependance_meteo, inclus, non_inclus, statut_actif, prix_minimal
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 1)
      RETURNING id
    `, [
      nom, description, categorie, lieu_id, duree_min,
      creneaux, plage_debut, plage_fin,
      age_min || 0, age_max || null, effectif_min || 1, effectif_max || 12,
      dependance_meteo || 0, inclus, non_inclus, prix_minimal || null
    ]);

    res.status(201).json({ 
      message: 'Activité créée', 
      id: result.rows[0].id 
    });
  } catch (error) {
    console.error('Erreur createActivite :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// PUT /api/activites/:id - Modifier une activité
async function updateActivite(req, res) {
  try {
    const { id } = req.params;
    const {
      nom, description, categorie, lieu_id, duree_min,
      creneaux, plage_debut, plage_fin,
      age_min, age_max, effectif_min, effectif_max,
      dependance_meteo, inclus, non_inclus, prix_minimal
    } = req.body;

    const result = await pool.query(`
      UPDATE activite SET
        nom = $1, description = $2, categorie = $3, lieu_id = $4, duree_min = $5,
        creneaux = $6, plage_debut = $7, plage_fin = $8,
        age_min = $9, age_max = $10, effectif_min = $11, effectif_max = $12,
        dependance_meteo = $13, inclus = $14, non_inclus = $15,
        prix_minimal = $16
      WHERE id = $17
    `, [
      nom, description, categorie, lieu_id, duree_min,
      creneaux, plage_debut, plage_fin,
      age_min || 0, age_max || null, effectif_min || 1, effectif_max || 12,
      dependance_meteo || 0, inclus, non_inclus, prix_minimal || null, id
    ]);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Activité non trouvée' });
    }

    res.json({ message: 'Activité mise à jour' });
  } catch (error) {
    console.error('Erreur updateActivite :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// DELETE /api/activites/:id - Désactiver une activité
async function desactiverActivite(req, res) {
  try {
    const { id } = req.params;

    await pool.query(
      'UPDATE activite SET statut_actif = 0 WHERE id = $1',
      [id]
    );

    await pool.query(`
      UPDATE circuit c
      SET c.statut = 'a_reviser'
      WHERE c.id IN (
        SELECT DISTINCT jc.circuit_id
        FROM jour_circuit jc
        JOIN element_jour ej ON ej.jour_circuit_id = jc.id
        WHERE ej.activite_id = $1
      )
    `, [id]);

    res.json({ message: 'Activité désactivée' });
  } catch (error) {
    console.error('Erreur desactiverActivite :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

module.exports = { 
  getAllActivites, 
  getActiviteById,
  createActivite,
  updateActivite,
  desactiverActivite
};
