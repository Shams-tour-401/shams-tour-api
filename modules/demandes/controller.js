// modules/demandes/controller.js
const { pool } = require('../../config/db');
const crypto = require('crypto');

// Générer une référence unique (ex: DEM-K7M4QX)
function genererReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Sans I, O, 0, 1 (ambigus)
  let ref = 'DEM-';
  for (let i = 0; i < 6; i++) {
    ref += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return ref;
}

// Générer un jeton de suivi long et aléatoire
function genererJeton() {
  return crypto.randomBytes(32).toString('hex');
}

// POST /api/demandes - Créer une demande
async function creerDemande(req, res) {
  try {
    const {
      destination_id,
      sans_circuit,
      date_depart,
      nombre_jours,
      adultes,
      enfants = 0,
      ages_enfants = [],
      profil,
      envies = [],
      rythme,
      budget,
      budget_type,
      nom_client,
      telephone,
      creneau_rappel,
      commentaire,
      cle_envoi,
      prix_estime
    } = req.body;

    // Récupérer l'identifiant depuis le token authentifié
    const userId = req.utilisateur ? req.utilisateur.id : null;

    // ✅ DÉCLARER LA VARIABLE EN PREMIER, AVANT TOUTE UTILISATION
    const sansCircuitNormalise = Number(sans_circuit) === 1 ? 1 : 0;
    console.log('🔍 sans_circuit reçu:', sans_circuit, '→ normalisé:', sansCircuitNormalise);

    // Vérification des champs obligatoires
    if (
      !destination_id ||
      !date_depart ||
      !nombre_jours ||
      !adultes ||
      !nom_client ||
      !telephone ||
      !cle_envoi
    ) {
      return res.status(400).json({
        error: 'Champs obligatoires manquants'
      });
    }

    if (!userId) {
      return res.status(401).json({
        error: 'Utilisateur non authentifié'
      });
    }

    // Vérifier si cette demande a déjà été envoyée
    const existante = await pool.query(
      'SELECT * FROM demande WHERE cle_envoi = $1',
      [cle_envoi]
    );

    if (existante.rows.length > 0) {
      return res.json({
        message: 'Demande déjà enregistrée',
        reference: existante.rows[0].reference,
        jeton_suivi: existante.rows[0].jeton_suivi,
        id: existante.rows[0].id
      });
    }

    // Générer une référence unique
    let reference;
    let referenceUnique = false;
    let tentatives = 0;

    while (!referenceUnique && tentatives < 10) {
      reference = genererReference();

      const check = await pool.query(
        'SELECT id FROM demande WHERE reference = $1',
        [reference]
      );

      if (check.rows.length === 0) {
        referenceUnique = true;
      }

      tentatives++;
    }

    if (!referenceUnique) {
      return res.status(500).json({
        error: 'Impossible de générer une référence unique'
      });
    }

    const jeton = genererJeton();

    // Enregistrer la demande
    const result = await pool.query(`
      INSERT INTO demande (
        reference,
        jeton_suivi,
        cle_envoi,
        statut,
        destination_id,
        sans_circuit,
        date_depart,
        nombre_jours,
        adultes,
        enfants,
        ages_enfants,
        profil,
        envies,
        rythme,
        budget,
        budget_type,
        nom_client,
        telephone,
        creneau_rappel,
        commentaire,
        prix_estime,
        utilisateur_id
      )
      VALUES (
        $1, $2, $3, 'demande_recue',
        $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21
      )
      RETURNING id
    `, [
      reference,
      jeton,
      cle_envoi,
      destination_id,
      sansCircuitNormalise,
      date_depart,
      nombre_jours,
      adultes,
      enfants,
      JSON.stringify(ages_enfants),
      profil,
      Array.isArray(envies) ? envies.join(',') : String(envies || ''),
      rythme,
      budget ?? null,
      budget_type ?? null,
      nom_client,
      telephone,
      creneau_rappel ?? null,
      commentaire ?? null,
      prix_estime || 0,
      userId
    ]);

    const demandeId = result.rows[0].id;

    // ✅ Vérifier ce qui a été écrit en base
    const verif = await pool.query(
      'SELECT id, reference, sans_circuit FROM demande WHERE id = $1',
      [demandeId]
    );
    console.log('✅ ÉCRIT EN BASE:', verif.rows[0]);

    // Enregistrer l'événement initial
    await pool.query(`
      INSERT INTO evenement (demande_id, type, detail)
      VALUES ($1, 'statut', 'Demande reçue')
    `, [demandeId]);

    return res.status(201).json({
      message: 'Demande envoyée avec succès',
      id: demandeId,
      reference,
      jeton_suivi: jeton,
      mention: "Votre demande n'est pas une réservation confirmée. Notre équipe vous contactera pour vérifier les disponibilités et confirmer votre voyage."
    });

  } catch (error) {
    console.error('Erreur creerDemande :', {
      message: error.message,
      code: error.code,
      detail: error.detail,
      constraint: error.constraint,
      stack: error.stack
    });

    return res.status(500).json({
      error: 'Erreur lors de la création de la demande',
      detail: process.env.NODE_ENV === 'development'
        ? error.message
        : undefined
    });
  }
}

// GET /api/demandes/suivi/:jeton
async function getDemandeByJeton(req, res) {
  try {
    const { jeton } = req.params;
    const result = await pool.query(`
      SELECT 
        d.*, 
        dest.nom AS destination_nom,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      WHERE d.jeton_suivi = $1
    `, [jeton]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const demande = result.rows[0];
    demande.telephone = masquerTelephone(demande.telephone);

    const propositions = await pool.query(`
      SELECT * FROM proposition
      WHERE demande_id = $1
      ORDER BY numero_version DESC
    `, [demande.id]);

    const statutsTraduits = {
      'demande_recue': 'Demande reçue',
      'a_contacter': 'Nous allons vous appeler',
      'disponibilites_a_verifier': 'Vérification en cours',
      'proposition_a_valider': 'Une proposition est à valider avec vous',
      'confirmee': 'Voyage confirmé',
      'annulee': 'Demande annulée'
    };

    res.json({
      ...demande,
      statut_libelle: statutsTraduits[demande.statut] || demande.statut,
      propositions: propositions.rows
    });

  } catch (error) {
    console.error('Erreur getDemandeByJeton :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

function masquerTelephone(tel) {
  if (!tel) return '';
  if (tel.length <= 6) return '••••••';
  return tel.substring(0, 4) + ' ••• ••• ' + tel.substring(tel.length - 3);
}

// GET /api/demandes - Liste des demandes (admin)
async function getAllDemandes(req, res) {
  try {
    const { statut, conseiller_id } = req.query;
    let query = `
      SELECT 
        d.*, 
        dest.nom AS destination_nom, 
        u.nom_complet AS conseiller_nom,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      LEFT JOIN utilisateur u ON d.conseiller_id = u.id
    `;
    const params = [];
    const conditions = [];

    if (statut) {
      conditions.push(`d.statut = $${params.length + 1}`);
      params.push(statut);
    }

    if (conseiller_id) {
      conditions.push(`d.conseiller_id = $${params.length + 1}`);
      params.push(conseiller_id);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY d.date_creation DESC';

    const result = await pool.query(query, params);
    const rows = result.rows;

    for (const demande of rows) {
      const doublons = await detecterDoublons(demande);
      demande.doublons = doublons;
      demande.a_doublon = doublons.length > 0;
    }

    res.json(rows);

  } catch (error) {
    console.error('Erreur getAllDemandes :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// Détecter les doublons
async function detecterDoublons(demande) {
  try {
    const result = await pool.query(`
      SELECT id, reference, date_depart, date_creation, statut
      FROM demande
      WHERE id != $1
        AND telephone = $2
        AND destination_id = $3
        AND ABS(date_depart - $4::date) <= 3
        AND (date_creation::date - $5::date) BETWEEN -7 AND 7
        AND statut != 'annulee'
      ORDER BY date_creation DESC
    `, [
      demande.id,
      demande.telephone,
      demande.destination_id,
      demande.date_depart,
      demande.date_creation
    ]);

    return result.rows;
  } catch (error) {
    console.error('Erreur detecterDoublons :', error);
    return [];
  }
}

// GET /api/demandes/:id
async function getDemandeById(req, res) {
  try {
    const { id } = req.params;
    const result = await pool.query(`
      SELECT 
        d.*, 
        dest.nom AS destination_nom, 
        u.nom_complet AS conseiller_nom,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      LEFT JOIN utilisateur u ON d.conseiller_id = u.id
      WHERE d.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const demande = result.rows[0];

    const evenements = await pool.query(`
      SELECT e.*, u.nom_complet AS auteur_nom
      FROM evenement e
      LEFT JOIN utilisateur u ON e.auteur_id = u.id
      WHERE e.demande_id = $1
      ORDER BY e.date_evenement DESC
    `, [demande.id]);

    const compteurAppels = await pool.query(`
      SELECT 
        COUNT(*) AS total,
        SUM(CASE WHEN detail LIKE '%abouti%' THEN 1 ELSE 0 END) AS aboutis,
        SUM(CASE WHEN DATE(date_evenement) = CURRENT_DATE THEN 1 ELSE 0 END) AS aujourd_hui,
        MAX(date_evenement) AS dernier_appel
      FROM evenement
      WHERE demande_id = $1 AND type = 'appel'
    `, [demande.id]);

    const notes = await pool.query(`
      SELECT n.*, u.nom_complet AS auteur_nom
      FROM note n
      LEFT JOIN utilisateur u ON n.auteur_id = u.id
      WHERE n.demande_id = $1
      ORDER BY n.date_creation DESC
    `, [demande.id]);

    const propositions = await pool.query(`
      SELECT * FROM proposition
      WHERE demande_id = $1
      ORDER BY numero_version DESC
    `, [demande.id]);

    res.json({
      ...demande,
      evenements: evenements.rows,
      notes: notes.rows,
      propositions: propositions.rows,
      stats_appels: {
        total: compteurAppels.rows[0].total || 0,
        aboutis: compteurAppels.rows[0].aboutis || 0,
        aujourd_hui: compteurAppels.rows[0].aujourd_hui || 0,
        dernier_appel: compteurAppels.rows[0].dernier_appel
      }
    });

  } catch (error) {
    console.error('Erreur getDemandeById :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// PUT /api/demandes/:id/statut
async function changerStatut(req, res) {
  try {
    const { id } = req.params;
    const { statut: nouveauStatut, motif } = req.body;

    const statutsValides = [
      'demande_recue', 'a_contacter', 'disponibilites_a_verifier',
      'proposition_a_valider', 'confirmee', 'annulee'
    ];

    if (!statutsValides.includes(nouveauStatut)) {
      return res.status(400).json({ error: 'Statut invalide' });
    }

    const demandes = await pool.query(
      'SELECT * FROM demande WHERE id = $1',
      [id]
    );

    if (demandes.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const demande = demandes.rows[0];
    const ancienStatut = demande.statut;

    const erreurs = await verifierReglesTransition(
      demande,
      ancienStatut,
      nouveauStatut,
      req.utilisateur,
      motif
    );

    if (erreurs.length > 0) {
      return res.status(400).json({
        error: 'Transition impossible',
        regles: erreurs
      });
    }

    if (nouveauStatut === 'annulee' && (!motif || motif.trim() === '')) {
      return res.status(400).json({ error: 'Motif obligatoire pour une annulation' });
    }

    await pool.query(
      'UPDATE demande SET statut = $1 WHERE id = $2',
      [nouveauStatut, id]
    );

    await pool.query(`
      INSERT INTO evenement (demande_id, type, auteur_id, detail)
      VALUES ($1, 'statut', $2, $3)
    `, [
      id,
      req.utilisateur.id,
      `Statut changé de "${ancienStatut}" à "${nouveauStatut}"${motif ? ' - Motif : ' + motif : ''}`
    ]);

    res.json({
      message: 'Statut mis à jour',
      ancienStatut,
      nouveauStatut
    });

  } catch (error) {
    console.error('Erreur changerStatut :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// Vérifier les règles de transition
async function verifierReglesTransition(demande, ancienStatut, nouveauStatut, utilisateur, motif) {
  const erreurs = [];

  // RÈGLE ABSOLUE : Une demande confirmée ne peut plus changer de statut
  if (ancienStatut === 'confirmee') {
    if (nouveauStatut !== 'annulee') {
      erreurs.push('Une demande confirmée ne peut plus être modifiée. Seule l\'annulation par un administrateur est possible.');
    }
    if (utilisateur.role !== 'administrateur' && nouveauStatut === 'annulee') {
      erreurs.push('Seul un administrateur peut annuler une demande confirmée.');
    }
    return erreurs;
  }

  if (ancienStatut === 'confirmee' && utilisateur.role !== 'administrateur') {
    if (nouveauStatut === 'annulee') {
      erreurs.push('Seul un administrateur peut annuler une demande confirmée');
    }
  }

  if (ancienStatut === 'a_contacter' && nouveauStatut === 'disponibilites_a_verifier') {
    const appels = await pool.query(`
      SELECT id FROM evenement
      WHERE demande_id = $1
        AND type = 'appel'
        AND detail LIKE '%abouti%'
    `, [demande.id]);

    if (appels.rows.length === 0) {
      erreurs.push('Au moins un appel abouti doit être enregistré avant de vérifier les disponibilités');
    }
  }

  if (ancienStatut === 'disponibilites_a_verifier' && nouveauStatut === 'proposition_a_valider') {
    const propositions = await pool.query(`
      SELECT id FROM proposition
      WHERE demande_id = $1
      ORDER BY numero_version DESC
      LIMIT 1
    `, [demande.id]);

    if (propositions.rows.length === 0) {
      erreurs.push('Aucune proposition n\'existe encore');
    } else {
      const lignesNonVerifiees = await pool.query(`
        SELECT COUNT(*) AS nb FROM element_proposition
        WHERE proposition_id = $1
          AND statut_disponibilite = 'a_verifier'
      `, [propositions.rows[0].id]);

      if (parseInt(lignesNonVerifiees.rows[0].nb) > 0) {
        erreurs.push(`${lignesNonVerifiees.rows[0].nb} ligne(s) de proposition encore à vérifier`);
      }
    }
  }

  if (ancienStatut === 'proposition_a_valider' && nouveauStatut === 'confirmee') {
    const propositions = await pool.query(`
      SELECT * FROM proposition
      WHERE demande_id = $1
      ORDER BY numero_version DESC
      LIMIT 1
    `, [demande.id]);

    if (propositions.rows.length === 0) {
      erreurs.push('Aucune proposition à valider');
    } else if (!propositions.rows[0].accord_date) {
      erreurs.push('L\'accord du client n\'est pas encore enregistré');
    }
  }

  if (ancienStatut === 'disponibilites_a_verifier' && nouveauStatut === 'confirmee') {
    const propositions = await pool.query(`
      SELECT * FROM proposition
      WHERE demande_id = $1
      ORDER BY numero_version DESC
      LIMIT 1
    `, [demande.id]);

    if (propositions.rows.length === 0) {
      erreurs.push('Aucune proposition n\'existe');
    } else if (!propositions.rows[0].accord_date) {
      erreurs.push('L\'accord du client n\'est pas enregistré');
    }

    const lignesNonVerifiees = await pool.query(`
      SELECT COUNT(*) AS nb FROM element_proposition
      WHERE proposition_id = $1
        AND statut_disponibilite = 'a_verifier'
    `, [propositions.rows[0]?.id || 0]);

    if (parseInt(lignesNonVerifiees.rows[0].nb) > 0) {
      erreurs.push('Toutes les disponibilités doivent être cochées');
    }
  }

  if (nouveauStatut === 'annulee' && motif === 'injoignable') {
    const appels = await pool.query(`
      SELECT 
        COUNT(DISTINCT DATE(date_evenement)) AS jours_differents,
        COUNT(*) AS total_tentatives
      FROM evenement
      WHERE demande_id = $1 
        AND type = 'appel'
        AND date_evenement >= (NOW() - INTERVAL '2 days')
    `, [demande.id]);

    const jours = parseInt(appels.rows[0].jours_differents) || 0;
    const total = parseInt(appels.rows[0].total_tentatives) || 0;

    if (jours < 2 || total < 3) {
      erreurs.push(
        `Annulation "injoignable" impossible : ${total} tentative(s) sur ${jours} jour(s) ` +
        `(minimum requis : 3 tentatives sur 2 jours différents)`
      );
    }
  }

  return erreurs;
}

// POST /api/demandes/:id/notes
async function ajouterNote(req, res) {
  try {
    const { id } = req.params;
    const { texte } = req.body;

    if (!texte || texte.trim() === '') {
      return res.status(400).json({ error: 'Le texte de la note est obligatoire' });
    }

    const demandes = await pool.query(
      'SELECT id FROM demande WHERE id = $1',
      [id]
    );

    if (demandes.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const result = await pool.query(`
      INSERT INTO note (demande_id, texte, auteur_id)
      VALUES ($1, $2, $3)
      RETURNING id
    `, [id, texte.trim(), req.utilisateur.id]);

    await pool.query(`
      INSERT INTO evenement (demande_id, type, auteur_id, detail)
      VALUES ($1, 'note', $2, $3)
    `, [id, req.utilisateur.id, 'Note ajoutée']);

    res.status(201).json({
      message: 'Note ajoutée',
      id: result.rows[0].id
    });
  } catch (error) {
    console.error('Erreur ajouterNote :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// POST /api/demandes/:id/appels
async function enregistrerAppel(req, res) {
  try {
    const { id } = req.params;
    const { resultat, resume } = req.body;

    if (!resultat) {
      return res.status(400).json({ error: 'Le résultat de l\'appel est obligatoire' });
    }

    const demandes = await pool.query(
      'SELECT id FROM demande WHERE id = $1',
      [id]
    );

    if (demandes.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const detail = `Appel (${resultat})${resume ? ' - ' + resume : ''}`;

    const result = await pool.query(`
      INSERT INTO evenement (demande_id, type, auteur_id, detail)
      VALUES ($1, 'appel', $2, $3)
      RETURNING id
    `, [id, req.utilisateur.id, detail]);

    res.status(201).json({
      message: 'Appel enregistré',
      id: result.rows[0].id
    });
  } catch (error) {
    console.error('Erreur enregistrerAppel :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// GET /api/demandes/suivi/ref/:reference
async function getDemandeByReference(req, res) {
  try {
    const { reference } = req.params;
    const result = await pool.query(`
      SELECT 
        d.*, 
        dest.nom AS destination_nom,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      WHERE d.reference = $1
    `, [reference]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const demande = result.rows[0];
    demande.telephone = demande.telephone.substring(0, 4) + ' ••• ••• ' + demande.telephone.slice(-3);

    const statutsTraduits = {
      'demande_recue': 'Demande reçue',
      'a_contacter': 'Nous allons vous appeler',
      'disponibilites_a_verifier': 'Vérification en cours',
      'proposition_a_valider': 'Une proposition est à valider',
      'confirmee': 'Voyage confirmé',
      'annulee': 'Demande annulée'
    };

    res.json({
      ...demande,
      statut_libelle: statutsTraduits[demande.statut] || demande.statut
    });

  } catch (error) {
    console.error('Erreur getDemandeByReference :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// PUT /api/demandes/:id
async function modifierDemande(req, res) {
  try {
    const { id } = req.params;
    const {
      date_depart, nombre_jours, adultes, enfants,
      ages_enfants, nom_client, telephone, commentaire,
      creneau_rappel,      // ✅ On récupère le créneau
      prix_estime,          // ✅ On récupère le nouveau prix
      elements              // ✅ On récupère les activités modifiées
    } = req.body;

    const demande = await pool.query('SELECT * FROM demande WHERE id = $1', [id]);
    if (demande.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    if (['confirmee', 'annulee'].includes(demande.rows[0].statut)) {
      return res.status(400).json({ error: 'Cette demande ne peut plus être modifiée.' });
    }

    const estCircuit = Number(demande.rows[0].sans_circuit) === 0;
    const nombreJoursFinal = estCircuit
      ? demande.rows[0].nombre_jours
      : (nombre_jours ?? demande.rows[0].nombre_jours);

    // ✅ UPDATE complet, avec creneau_rappel et prix_estime
    await pool.query(`
      UPDATE demande SET
        date_depart = COALESCE($1, date_depart),
        nombre_jours = $2,
        adultes = COALESCE($3, adultes),
        enfants = COALESCE($4, enfants),
        ages_enfants = COALESCE($5, ages_enfants),
        nom_client = COALESCE($6, nom_client),
        telephone = COALESCE($7, telephone),
        commentaire = COALESCE($8, commentaire),
        creneau_rappel = COALESCE($9, creneau_rappel),
        prix_estime = COALESCE($10, prix_estime),
        date_modification = CURRENT_TIMESTAMP
      WHERE id = $11
    `, [
      date_depart,
      nombreJoursFinal,
      adultes,
      enfants,
      ages_enfants ? JSON.stringify(ages_enfants) : null,
      nom_client,
      telephone,
      commentaire,
      creneau_rappel,     // ✅ $9
      prix_estime,        // ✅ $10
      id                  // ✅ $11
    ]);

    // ✅ Si des activités ont été modifiées, on les enregistre
    // (utile si tu as une table de liaison ou un champ JSON)
    if (Array.isArray(elements)) {
      // Si tu stockes les activités dans une table "demande_activite" :
      // await pool.query('DELETE FROM demande_activite WHERE demande_id = $1', [id]);
      // for (const el of elements) {
      //   await pool.query(
      //     'INSERT INTO demande_activite (demande_id, activite_id, prix_vente) VALUES ($1, $2, $3)',
      //     [id, el.activite_id || el.id, el.prix_vente]
      //   );
      // }
      
      // Si tu n'as PAS de table de liaison, on peut stocker dans un champ JSON :
      // await pool.query('UPDATE demande SET elements_json = $1 WHERE id = $2', [JSON.stringify(elements), id]);
      
      console.log('📦 Activités mises à jour:', elements.length);
    }

    // ✅ Log pour vérifier
    const verif = await pool.query(
      'SELECT id, prix_estime, creneau_rappel, date_modification FROM demande WHERE id = $1',
      [id]
    );
    console.log('✅ MODIFICATION ENREGISTRÉE:', verif.rows[0]);

    res.json({ 
      message: 'Demande modifiée avec succès',
      demande: verif.rows[0]
    });
  } catch (error) {
    console.error('Erreur modifierDemande :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// DELETE /api/demandes/:id
async function supprimerDemande(req, res) {
  try {
    const { id } = req.params;

    const demande = await pool.query('SELECT * FROM demande WHERE id = $1', [id]);
    if (demande.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    if (['confirmee', 'annulee'].includes(demande.rows[0].statut)) {
      return res.status(400).json({ error: 'Cette demande ne peut plus être supprimée.' });
    }

    await pool.query('DELETE FROM evenement WHERE demande_id = $1', [id]);
    await pool.query('DELETE FROM note WHERE demande_id = $1', [id]);
    await pool.query('DELETE FROM proposition WHERE demande_id = $1', [id]);
    await pool.query('DELETE FROM demande WHERE id = $1', [id]);

    res.json({ message: 'Demande supprimée avec succès' });
  } catch (error) {
    console.error('Erreur supprimerDemande :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// GET /api/demandes/mes-demandes - Demandes de l'utilisateur connecté
async function getMesDemandes(req, res) {
  try {
    const userId = req.utilisateur.id;

    const result = await pool.query(`
      SELECT 
        d.*,
        dest.nom AS destination_nom,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      WHERE d.utilisateur_id = $1
      ORDER BY d.date_creation DESC
    `, [userId]);

    const statutsTraduits = {
      'demande_recue': 'Demande reçue',
      'a_contacter': 'Nous allons vous appeler',
      'disponibilites_a_verifier': 'Vérification en cours',
      'proposition_a_valider': 'Une proposition est à valider',
      'confirmee': 'Voyage confirmé',
      'annulee': 'Demande annulée'
    };

    const demandes = result.rows.map(d => ({
      ...d,
      statut_libelle: statutsTraduits[d.statut] || d.statut,
      telephone: d.telephone ? d.telephone.substring(0, 4) + ' ••• ••• ' + d.telephone.slice(-3) : ''
    }));

    res.json(demandes);
  } catch (error) {
    console.error('Erreur getMesDemandes :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

module.exports = {
  creerDemande,
  getDemandeByJeton,
  getDemandeByReference,
  getAllDemandes,
  getDemandeById,
  changerStatut,
  ajouterNote,
  enregistrerAppel,
  verifierReglesTransition,
  getMesDemandes,
  detecterDoublons,
  modifierDemande,
  supprimerDemande
};
