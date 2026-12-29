// modules/demandes/controller.js
const { pool } = require('../../config/db');
const crypto = require('crypto');
const { envoyerEmail } = require('../../utils/email');
const {
  templateDemande,
  templateBienvenue,
  templateCodePin,
  templateAdminDemande,
} = require('../../utils/emailTemplates');

// Générer une référence unique
function genererReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let ref = 'DEM-';
  for (let i = 0; i < 6; i++) {
    ref += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return ref;
}

// Générer un jeton de suivi
function genererJeton() {
  return crypto.randomBytes(32).toString('hex');
}

// ✅ Récupérer les activités d'une demande AVEC les photos
async function getElementsDemande(demandeId) {
  try {
    console.log(`\n🔍 getElementsDemande(${demandeId}) - DÉBUT`);

    const brutes = await pool.query(
      'SELECT * FROM demande_activite WHERE demande_id = $1',
      [demandeId]
    );
    console.log(`📦 Lignes brutes dans demande_activite: ${brutes.rows.length}`);

    const result = await pool.query(`
      SELECT
        da.id,
        da.demande_id,
        da.activite_id,
        da.prix_vente,
        da.prix_enfant,
        da.prix_minimal,
        COALESCE(a.nom, 'Activité supprimée') AS activite_nom,
        COALESCE(a.nom, 'Activité supprimée') AS nom,
        a.description,
        a.duree_min,
        a.lieu_id,
        a.categorie,
        a.inclus,
        a.non_inclus,
        a.effectif_min,
        a.effectif_max,
        a.age_min,
        a.age_max,
        COALESCE(
          (SELECT ARRAY_AGG(p.fichier ORDER BY p.id)
           FROM photo p
           WHERE p.activite_id = a.id),
          ARRAY[]::TEXT[]
        ) AS photos_urls
      FROM demande_activite da
      LEFT JOIN activite a ON da.activite_id = a.id
      WHERE da.demande_id = $1
      ORDER BY da.id
    `, [demandeId]);

    console.log(`📦 getElementsDemande(${demandeId}): ${result.rows.length} activité(s) après JOIN`);
    if (result.rows.length > 0) {
      console.log('📦 Détail:', result.rows.map(r => ({
        id: r.id,
        activite_id: r.activite_id,
        nom: r.nom,
        prix_vente: r.prix_vente,
        nb_photos: r.photos_urls?.length || 0,
      })));
    }
    console.log(`🔍 getElementsDemande(${demandeId}) - FIN\n`);
    return result.rows;
  } catch (error) {
    console.error('❌ Erreur getElementsDemande:', error);
    return [];
  }
}

// POST /api/demandes
async function creerDemande(req, res) {
  const client = await pool.connect();
  try {
    const {
      destination_id, sans_circuit, date_depart, nombre_jours,
      adultes, enfants = 0, ages_enfants = [],
      profil, envies = [], rythme, budget, budget_type,
      nom_client, telephone, creneau_rappel, commentaire,
      cle_envoi, prix_estime, elements
    } = req.body;

    console.log('\n📥 ===== CRÉATION DEMANDE =====');
    console.log('📥 Body reçu:', {
      destination_id, sans_circuit, adultes, enfants, prix_estime,
      nb_elements: elements?.length || 0,
      elements_ids: elements?.map(e => e.activite_id || e.id),
    });

    const userId = req.utilisateur ? req.utilisateur.id : null;
    const sansCircuitNormalise = Number(sans_circuit) === 1 ? 1 : 0;

    if (!destination_id || !date_depart || !nombre_jours || !adultes ||
        !nom_client || !telephone || !cle_envoi) {
      return res.status(400).json({ error: 'Champs obligatoires manquants' });
    }

    if (!userId) {
      return res.status(401).json({ error: 'Utilisateur non authentifié' });
    }

    const existante = await client.query(
      'SELECT * FROM demande WHERE cle_envoi = $1',
      [cle_envoi]
    );

    if (existante.rows.length > 0) {
      console.log('♻️ Demande déjà existante, id:', existante.rows[0].id);
      return res.json({
        message: 'Demande déjà enregistrée',
        reference: existante.rows[0].reference,
        jeton_suivi: existante.rows[0].jeton_suivi,
        id: existante.rows[0].id
      });
    }

    let reference;
    let referenceUnique = false;
    let tentatives = 0;

    while (!referenceUnique && tentatives < 10) {
      reference = genererReference();
      const check = await client.query('SELECT id FROM demande WHERE reference = $1', [reference]);
      if (check.rows.length === 0) referenceUnique = true;
      tentatives++;
    }

    if (!referenceUnique) {
      return res.status(500).json({ error: 'Impossible de générer une référence unique' });
    }

    const jeton = genererJeton();

    await client.query('BEGIN');

    const result = await client.query(`
      INSERT INTO demande (
        reference, jeton_suivi, cle_envoi, statut,
        destination_id, sans_circuit, date_depart, nombre_jours,
        adultes, enfants, ages_enfants, profil, envies, rythme,
        budget, budget_type, nom_client, telephone, creneau_rappel,
        commentaire, prix_estime, utilisateur_id
      ) VALUES (
        $1, $2, $3, 'demande_recue',
        $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        $14, $15, $16, $17, $18, $19, $20, $21
      ) RETURNING id
    `, [
      reference, jeton, cle_envoi, destination_id, sansCircuitNormalise,
      date_depart, nombre_jours, adultes, enfants,
      JSON.stringify(ages_enfants), profil,
      Array.isArray(envies) ? envies.join(',') : String(envies || ''),
      rythme, budget ?? null, budget_type ?? null,
      nom_client, telephone, creneau_rappel ?? null,
      commentaire ?? null, prix_estime || 0, userId
    ]);

    const demandeId = result.rows[0].id;
    console.log('✅ Demande créée avec id:', demandeId);

    console.log('📦 === DÉBUT INSERTION ACTIVITÉS ===');
    if (Array.isArray(elements) && elements.length > 0) {
      for (let i = 0; i < elements.length; i++) {
        const el = elements[i];
        const activiteId = el.activite_id || el.id;

        console.log(`📦 [${i + 1}/${elements.length}] INSERT:`, {
          demande_id: demandeId,
          activite_id: activiteId,
          prix_vente: el.prix_vente,
          prix_enfant: el.prix_enfant,
          prix_minimal: el.prix_minimal,
        });

        try {
          const insertResult = await client.query(`
            INSERT INTO demande_activite (demande_id, activite_id, prix_vente, prix_enfant, prix_minimal)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id
          `, [
            demandeId,
            activiteId,
            Number(el.prix_vente) || 0,
            Number(el.prix_enfant) || 0,
            el.prix_minimal ? Number(el.prix_minimal) : null
          ]);
          console.log(`  ✅ Activité ${activiteId} insérée (id=${insertResult.rows[0].id})`);
        } catch (err) {
          console.error(`  ❌ ERREUR INSERT activité ${activiteId}:`, {
            message: err.message,
            code: err.code,
            detail: err.detail,
            constraint: err.constraint,
          });
          await client.query('ROLLBACK');
          return res.status(500).json({
            error: 'Erreur lors de l\'insertion des activités',
            detail: err.message,
            activite_id: activiteId
          });
        }
      }
    } else {
      console.log('⚠️ AUCUNE ACTIVITÉ À INSÉRER');
    }
    console.log('📦 === FIN INSERTION ACTIVITÉS ===');

    await client.query(`
      INSERT INTO evenement (demande_id, type, detail)
      VALUES ($1, 'statut', 'Demande reçue')
    `, [demandeId]);

    const verif = await client.query(
      'SELECT COUNT(*) AS nb FROM demande_activite WHERE demande_id = $1',
      [demandeId]
    );
    console.log('✅ VÉRIFICATION FINALE: ', verif.rows[0].nb, 'activité(s) en base pour demande', demandeId);

    await client.query('COMMIT');

    // ✅ ENVOYER LES EMAILS (client + admin)
    try {
      // Récupérer les infos du client et de la destination
      const userResult = await pool.query(
        'SELECT email, nom, prenom FROM utilisateur WHERE id = $1',
        [userId]
      );
      const destResult = await pool.query(
        'SELECT nom FROM destination WHERE id = $1',
        [destination_id]
      );

      const user = userResult.rows[0];
      const destinationNom = destResult.rows[0]?.nom || 'Séjour personnalisé';
      const typeDemandeLabel = sansCircuitNormalise === 1 ? 'Activité / Séjour' : 'Circuit';

      // ✅ EMAIL AU CLIENT
      if (user && user.email) {
        try {
          const templateClient = templateDemande({
            nom: user.nom,
            prenom: user.prenom,
            reference,
            destination: destinationNom,
            dateDepart: new Date(date_depart).toLocaleDateString('fr-FR'),
            prixEstime: prix_estime,
            jetonSuivi: jeton,
          });

          await envoyerEmail({
            to: user.email,
            subject: templateClient.subject,
            html: templateClient.html,
          });
          console.log(`✅ Email client envoyé à ${user.email}`);
        } catch (err) {
          console.error('⚠️ Email client non envoyé:', err.message);
        }
      }

      // ✅ EMAIL À L'ADMIN
      const adminEmail = process.env.ADMIN_EMAIL;
      if (adminEmail) {
        try {
          const templateAdmin = templateAdminDemande({
            reference,
            nomClient: nom_client,
            telephone,
            emailClient: user?.email || null,
            destination: destinationNom,
            dateDepart: new Date(date_depart).toLocaleDateString('fr-FR'),
            nombreJours: nombre_jours,
            adultes,
            enfants,
            prixEstime: prix_estime,
            typeDemande: typeDemandeLabel,
            activites: elements || [],
            lienAdmin: 'https://shams-tour-admin.onrender.com/login',
          });

          await envoyerEmail({
            to: adminEmail,
            subject: templateAdmin.subject,
            html: templateAdmin.html,
          });
          console.log(`✅ Email admin envoyé à ${adminEmail}`);
        } catch (err) {
          console.error('⚠️ Email admin non envoyé:', err.message);
        }
      } else {
        console.warn('⚠️ ADMIN_EMAIL non défini dans les variables d\'environnement');
      }
    } catch (emailError) {
      console.error('⚠️ Erreur globale envoi emails:', emailError.message);
      // On ne bloque pas la création si l'email échoue
    }

    return res.status(201).json({
      message: 'Demande envoyée avec succès',
      id: demandeId,
      reference,
      jeton_suivi: jeton,
      nb_activites: verif.rows[0].nb,
      mention: "Votre demande n'est pas une réservation confirmée. Notre équipe vous contactera pour vérifier les disponibilités et confirmer votre voyage."
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erreur creerDemande :', error);
    return res.status(500).json({
      error: 'Erreur lors de la création de la demande',
      detail: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    client.release();
  }
}

// GET /api/demandes/suivi/:jeton
async function getDemandeByJeton(req, res) {
  try {
    const { jeton } = req.params;
    const result = await pool.query(`
      SELECT d.*, dest.nom AS destination_nom,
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
    demande.elements = await getElementsDemande(demande.id);

    const propositions = await pool.query(`
      SELECT * FROM proposition
      WHERE demande_id = $1 ORDER BY numero_version DESC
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

// GET /api/demandes (admin)
async function getAllDemandes(req, res) {
  try {
    const { statut, conseiller_id } = req.query;
    let query = `
      SELECT d.*, dest.nom AS destination_nom, u.nom_complet AS conseiller_nom,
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

    if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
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
      WHERE id != $1 AND telephone = $2 AND destination_id = $3
        AND ABS(date_depart - $4::date) <= 3
        AND (date_creation::date - $5::date) BETWEEN -7 AND 7
        AND statut != 'annulee'
      ORDER BY date_creation DESC
    `, [
      demande.id, demande.telephone, demande.destination_id,
      demande.date_depart, demande.date_creation
    ]);
    return result.rows;
  } catch (error) {
    return [];
  }
}

// GET /api/demandes/:id
async function getDemandeById(req, res) {
  try {
    const { id } = req.params;
    console.log(`\n📥 getDemandeById(${id}) - DÉBUT`);

    const result = await pool.query(`
      SELECT
        d.*,
        dest.nom AS destination_nom,
        u.nom_complet AS conseiller_nom,
        cl.email AS email_client,
        cl.nom_complet AS client_nom,
        COALESCE(d.sexe, cl.sexe) AS sexe_client,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      LEFT JOIN utilisateur u ON d.conseiller_id = u.id
      LEFT JOIN utilisateur cl ON d.utilisateur_id = cl.id
      WHERE d.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const demande = result.rows[0];

    demande.email = demande.email_client || null;
    demande.sexe = demande.sexe_client || null;
    demande.client_nom = demande.client_nom || null;

    demande.elements = await getElementsDemande(demande.id);
    console.log(`📦 Demande ${id} trouvée:`, {
      id: demande.id,
      sans_circuit: demande.sans_circuit,
      prix_estime: demande.prix_estime,
      email: demande.email,
      sexe: demande.sexe,
    });

    console.log(`📤 getDemandeById(${id}): ${demande.elements.length} activité(s) ajoutée(s)`);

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
      WHERE demande_id = $1 ORDER BY numero_version DESC
    `, [demande.id]);

    console.log(`📤 getDemandeById(${id}) - FIN\n`);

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
    console.error('❌ Erreur getDemandeById :', error);
    res.status(500).json({ error: 'Erreur serveur', detail: error.message });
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

    const demandes = await pool.query('SELECT * FROM demande WHERE id = $1', [id]);
    if (demandes.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const demande = demandes.rows[0];
    const ancienStatut = demande.statut;

    const erreurs = await verifierReglesTransition(demande, ancienStatut, nouveauStatut, req.utilisateur, motif);
    if (erreurs.length > 0) {
      return res.status(400).json({ error: 'Transition impossible', regles: erreurs });
    }

    if (nouveauStatut === 'annulee' && (!motif || motif.trim() === '')) {
      return res.status(400).json({ error: 'Motif obligatoire pour une annulation' });
    }

    await pool.query('UPDATE demande SET statut = $1 WHERE id = $2', [nouveauStatut, id]);

    await pool.query(`
      INSERT INTO evenement (demande_id, type, auteur_id, detail)
      VALUES ($1, 'statut', $2, $3)
    `, [
      id, req.utilisateur.id,
      `Statut changé de "${ancienStatut}" à "${nouveauStatut}"${motif ? ' - Motif : ' + motif : ''}`
    ]);

    res.json({ message: 'Statut mis à jour', ancienStatut, nouveauStatut });
  } catch (error) {
    console.error('Erreur changerStatut :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// Vérifier règles de transition
async function verifierReglesTransition(demande, ancienStatut, nouveauStatut, utilisateur, motif) {
  const erreurs = [];

  if (ancienStatut === 'confirmee') {
    if (nouveauStatut !== 'annulee') {
      erreurs.push('Une demande confirmée ne peut plus être modifiée.');
    }
    if (utilisateur.role !== 'administrateur' && nouveauStatut === 'annulee') {
      erreurs.push('Seul un administrateur peut annuler une demande confirmée.');
    }
    return erreurs;
  }

  if (ancienStatut === 'a_contacter' && nouveauStatut === 'disponibilites_a_verifier') {
    const appels = await pool.query(`
      SELECT id FROM evenement WHERE demande_id = $1 AND type = 'appel' AND detail LIKE '%abouti%'
    `, [demande.id]);
    if (appels.rows.length === 0) erreurs.push('Au moins un appel abouti requis');
  }

  if (ancienStatut === 'disponibilites_a_verifier' && nouveauStatut === 'proposition_a_valider') {
    const propositions = await pool.query(`
      SELECT id FROM proposition WHERE demande_id = $1 ORDER BY numero_version DESC LIMIT 1
    `, [demande.id]);
    if (propositions.rows.length === 0) {
      erreurs.push('Aucune proposition');
    } else {
      const lignes = await pool.query(`
        SELECT COUNT(*) AS nb FROM element_proposition WHERE proposition_id = $1 AND statut_disponibilite = 'a_verifier'
      `, [propositions.rows[0].id]);
      if (parseInt(lignes.rows[0].nb) > 0) {
        erreurs.push(`${lignes.rows[0].nb} ligne(s) à vérifier`);
      }
    }
  }

  if (ancienStatut === 'proposition_a_valider' && nouveauStatut === 'confirmee') {
    const propositions = await pool.query(`
      SELECT * FROM proposition WHERE demande_id = $1 ORDER BY numero_version DESC LIMIT 1
    `, [demande.id]);
    if (propositions.rows.length === 0) erreurs.push('Aucune proposition à valider');
    else if (!propositions.rows[0].accord_date) erreurs.push('Accord client non enregistré');
  }

  if (nouveauStatut === 'annulee' && motif === 'injoignable') {
    const appels = await pool.query(`
      SELECT COUNT(DISTINCT DATE(date_evenement)) AS jours, COUNT(*) AS total
      FROM evenement WHERE demande_id = $1 AND type = 'appel'
        AND date_evenement >= (NOW() - INTERVAL '2 days')
    `, [demande.id]);
    const jours = parseInt(appels.rows[0].jours) || 0;
    const total = parseInt(appels.rows[0].total) || 0;
    if (jours < 2 || total < 3) {
      erreurs.push(`Minimum 3 tentatives sur 2 jours (actuel: ${total}/${jours})`);
    }
  }

  return erreurs;
}

// POST /api/demandes/:id/notes
async function ajouterNote(req, res) {
  try {
    const { id } = req.params;
    const { texte } = req.body;
    if (!texte || texte.trim() === '') return res.status(400).json({ error: 'Texte obligatoire' });

    const demandes = await pool.query('SELECT id FROM demande WHERE id = $1', [id]);
    if (demandes.rows.length === 0) return res.status(404).json({ error: 'Demande non trouvée' });

    const result = await pool.query(`
      INSERT INTO note (demande_id, texte, auteur_id) VALUES ($1, $2, $3) RETURNING id
    `, [id, texte.trim(), req.utilisateur.id]);

    await pool.query(`
      INSERT INTO evenement (demande_id, type, auteur_id, detail) VALUES ($1, 'note', $2, 'Note ajoutée')
    `, [id, req.utilisateur.id]);

    res.status(201).json({ message: 'Note ajoutée', id: result.rows[0].id });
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
    if (!resultat) return res.status(400).json({ error: 'Résultat obligatoire' });

    const demandes = await pool.query('SELECT id FROM demande WHERE id = $1', [id]);
    if (demandes.rows.length === 0) return res.status(404).json({ error: 'Demande non trouvée' });

    const detail = `Appel (${resultat})${resume ? ' - ' + resume : ''}`;
    const result = await pool.query(`
      INSERT INTO evenement (demande_id, type, auteur_id, detail) VALUES ($1, 'appel', $2, $3) RETURNING id
    `, [id, req.utilisateur.id, detail]);

    res.status(201).json({ message: 'Appel enregistré', id: result.rows[0].id });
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
      SELECT d.*, dest.nom AS destination_nom,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      WHERE d.reference = $1
    `, [reference]);

    if (result.rows.length === 0) return res.status(404).json({ error: 'Demande non trouvée' });

    const demande = result.rows[0];
    demande.telephone = demande.telephone.substring(0, 4) + ' ••• ••• ' + demande.telephone.slice(-3);
    demande.elements = await getElementsDemande(demande.id);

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
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const {
      date_depart, nombre_jours, adultes, enfants,
      ages_enfants, nom_client, telephone, commentaire,
      creneau_rappel, prix_estime, elements
    } = req.body;

    console.log(`\n📥 modifierDemande(${id}) - DÉBUT`);
    console.log('📥 Body:', {
      adultes, enfants, prix_estime,
      nb_elements: elements?.length || 0,
      elements_ids: elements?.map(e => e.activite_id || e.id),
    });

    const demande = await client.query('SELECT * FROM demande WHERE id = $1', [id]);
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

    await client.query('BEGIN');

    await client.query(`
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
      date_depart, nombreJoursFinal, adultes, enfants,
      ages_enfants ? JSON.stringify(ages_enfants) : null,
      nom_client, telephone, commentaire,
      creneau_rappel, prix_estime, id
    ]);

    if (Array.isArray(elements)) {
      console.log(`📦 Mise à jour activités: ${elements.length}`);
      await client.query('DELETE FROM demande_activite WHERE demande_id = $1', [id]);
      for (const el of elements) {
        const activiteId = el.activite_id || el.id;
        console.log(`  📦 INSERT: activite_id=${activiteId}, prix_vente=${el.prix_vente}`);
        await client.query(`
          INSERT INTO demande_activite (demande_id, activite_id, prix_vente, prix_enfant, prix_minimal)
          VALUES ($1, $2, $3, $4, $5)
        `, [
          id, activiteId,
          Number(el.prix_vente) || 0,
          Number(el.prix_enfant) || 0,
          el.prix_minimal ? Number(el.prix_minimal) : null
        ]);
        console.log(`  ✅ Activité ${activiteId} mise à jour`);
      }
    }

    const verif = await client.query(
      'SELECT COUNT(*) AS nb FROM demande_activite WHERE demande_id = $1',
      [id]
    );
    console.log(`✅ VÉRIFICATION: ${verif.rows[0].nb} activité(s) en base pour demande ${id}`);

    const verif2 = await client.query(
      'SELECT id, prix_estime, creneau_rappel, date_modification FROM demande WHERE id = $1',
      [id]
    );
    console.log('✅ MODIFICATION ENREGISTRÉE:', verif2.rows[0]);

    await client.query('COMMIT');
    console.log(`📥 modifierDemande(${id}) - FIN\n`);

    res.json({
      message: 'Demande modifiée avec succès',
      demande: verif2.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erreur modifierDemande :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  } finally {
    client.release();
  }
}

// DELETE /api/demandes/:id
async function supprimerDemande(req, res) {
  const client = await pool.connect();
  try {
    const { id } = req.params;

    const demande = await client.query('SELECT * FROM demande WHERE id = $1', [id]);
    if (demande.rows.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée' });
    }

    const d = demande.rows[0];

    if (['confirmee', 'annulee'].includes(d.statut)) {
      return res.status(400).json({ error: 'Cette demande ne peut plus être supprimée.' });
    }

    await client.query('BEGIN');

    // ✅ Archiver AVANT suppression
    await client.query(`
      INSERT INTO demande_supprimee (
        demande_id, reference, nom_client, telephone,
        destination_id, statut_avant, date_creation_demande, supprime_par
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
      d.id, d.reference, d.nom_client, d.telephone,
      d.destination_id, d.statut, d.date_creation,
      req.utilisateur?.id || null
    ]);

    await client.query('DELETE FROM demande_activite WHERE demande_id = $1', [id]);
    await client.query('DELETE FROM evenement WHERE demande_id = $1', [id]);
    await client.query('DELETE FROM note WHERE demande_id = $1', [id]);
    await client.query('DELETE FROM proposition WHERE demande_id = $1', [id]);
    await client.query('DELETE FROM demande WHERE id = $1', [id]);

    await client.query('COMMIT');

    res.json({ message: 'Demande supprimée avec succès' });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur supprimerDemande :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  } finally {
    client.release();
  }
}

// GET /api/demandes/mes-demandes
async function getMesDemandes(req, res) {
  try {
    const userId = req.utilisateur.id;
    console.log(`\n📥 getMesDemandes(userId=${userId}) - DÉBUT`);

    const result = await pool.query(`
      SELECT d.*, dest.nom AS destination_nom,
        CASE WHEN d.sans_circuit = 0 THEN 'circuit' ELSE 'activite' END AS type_demande
      FROM demande d
      LEFT JOIN destination dest ON dest.id = d.destination_id
      WHERE d.utilisateur_id = $1
      ORDER BY d.date_creation DESC
    `, [userId]);

    console.log(`📦 ${result.rows.length} demande(s) trouvée(s)`);

    const statutsTraduits = {
      'demande_recue': 'Demande reçue',
      'a_contacter': 'Nous allons vous appeler',
      'disponibilites_a_verifier': 'Vérification en cours',
      'proposition_a_valider': 'Une proposition est à valider',
      'confirmee': 'Voyage confirmé',
      'annulee': 'Demande annulée'
    };

    const demandes = await Promise.all(result.rows.map(async (d) => {
      const elements = await getElementsDemande(d.id);
      console.log(`  → Demande ${d.id}: ${elements.length} activité(s)`);
      return {
        ...d,
        elements,
        statut_libelle: statutsTraduits[d.statut] || d.statut,
        telephone: d.telephone ? d.telephone.substring(0, 4) + ' ••• ••• ' + d.telephone.slice(-3) : ''
      };
    }));

    console.log(`📤 getMesDemandes - FIN\n`);
    res.json(demandes);
  } catch (error) {
    console.error('❌ Erreur getMesDemandes :', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// GET /api/demandes/stats/supprimees
async function getStatsSupprimees(req, res) {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE date_suppression >= CURRENT_DATE) AS aujourd_hui,
        COUNT(*) FILTER (WHERE date_suppression >= NOW() - INTERVAL '7 days') AS cette_semaine,
        COUNT(*) FILTER (WHERE date_suppression >= NOW() - INTERVAL '30 days') AS ce_mois
      FROM demande_supprimee
    `);
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erreur getStatsSupprimees :', error);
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
  supprimerDemande,
  getStatsSupprimees
};
