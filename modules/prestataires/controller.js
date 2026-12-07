// modules/prestataires/controller.js
const { pool } = require('../../config/db');

// GET /api/prestataires - Liste tous les prestataires
async function getAllPrestataires(req, res) {
  try {
    const result = await pool.query(`
      SELECT p.*,
        (SELECT COUNT(*) FROM dependance d WHERE d.prestataire_lie_id = p.id) AS nb_dependances
      FROM prestataire p
      ORDER BY p.nom
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Erreur getAllPrestataires :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// GET /api/prestataires/:id - Détail d'un prestataire
async function getPrestataireById(req, res) {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'SELECT * FROM prestataire WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Prestataire non trouvé' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erreur getPrestataireById :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// POST /api/prestataires - Créer un prestataire
async function createPrestataire(req, res) {
  try {
    const { nom, telephones, notes, statut } = req.body;

    if (!nom) {
      return res.status(400).json({ error: 'Le nom est obligatoire' });
    }

    const result = await pool.query(`
      INSERT INTO prestataire (nom, telephones, notes, statut)
      VALUES ($1, $2, $3, $4)
      RETURNING id
    `, [
      nom,
      telephones || null,
      notes || null,
      statut || 'actif'
    ]);

    res.status(201).json({
      message: 'Prestataire créé',
      id: result.rows[0].id
    });
  } catch (error) {
    console.error('Erreur createPrestataire :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// PUT /api/prestataires/:id - Modifier un prestataire
async function updatePrestataire(req, res) {
  try {
    const { id } = req.params;
    const { nom, telephones, notes, statut } = req.body;

    const result = await pool.query(`
      UPDATE prestataire SET
        nom = $1, telephones = $2, notes = $3, statut = $4
      WHERE id = $5
    `, [nom, telephones, notes, statut, id]);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Prestataire non trouvé' });
    }

    res.json({ message: 'Prestataire mis à jour' });
  } catch (error) {
    console.error('Erreur updatePrestataire :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// DELETE /api/prestataires/:id - Désactiver un prestataire
async function desactiverPrestataire(req, res) {
  try {
    const { id } = req.params;

    // ✅ Correction : guillemets simples pour 'inactif'
    await pool.query(
      "UPDATE prestataire SET statut = 'inactif' WHERE id = $1",
      [id]
    );

    res.json({ message: 'Prestataire désactivé' });
  } catch (error) {
    console.error('Erreur desactiverPrestataire :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

module.exports = {
  getAllPrestataires,
  getPrestataireById,
  createPrestataire,
  updatePrestataire,
  desactiverPrestataire
};
