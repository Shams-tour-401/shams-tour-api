// modules/ai/routes.js
const express = require('express');
const router = express.Router();
const OpenAI = require('openai');
const { pool } = require('../../config/db');

const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

// POST /api/ai/generer-sejour
router.post('/generer-sejour', async (req, res) => {
  try {
    const { jours, adultes, enfants = 0, activitesIds, utilisateur_id } = req.body;

    // ✅ Validation
    if (!jours || !adultes || !activitesIds || activitesIds.length === 0) {
      return res.status(400).json({ 
        error: "Paramètres manquants : jours, adultes, activitesIds requis." 
      });
    }

    console.log('\n🤖 ===== GÉNÉRATION ITINÉRAIRE =====');
    console.log('🤖 Paramètres:', { jours, adultes, enfants, activitesIds, utilisateur_id });

    // ✅ 1. RÉCUPÉRER LES VRAIES DONNÉES DES ACTIVITÉS
    const activitesResult = await pool.query(`
      SELECT 
        a.id,
        a.nom,
        a.description,
        a.duree_min,
        a.categorie,
        a.inclus,
        a.non_inclus,
        a.lieu_id,
        a.effectif_min,
        a.effectif_max,
        COALESCE(
          (SELECT ARRAY_AGG(p.fichier ORDER BY p.id)
           FROM photo p WHERE p.activite_id = a.id),
          ARRAY[]::TEXT[]
        ) AS photos_urls,
        (SELECT t.prix_vente FROM tarif t 
         WHERE t.activite_id = a.id AND t.statut = 'confirme' 
           AND t.unite = 'par_adulte' LIMIT 1) AS prix_vente,
        (SELECT t.prix_vente FROM tarif t 
         WHERE t.activite_id = a.id AND t.statut = 'confirme' 
           AND t.unite = 'par_enfant' LIMIT 1) AS prix_enfant
      FROM activite a
      WHERE a.id = ANY($1::int[])
    `, [activitesIds]);

    const activites = activitesResult.rows;
    console.log(`📦 ${activites.length} activité(s) trouvée(s)`);

    if (activites.length === 0) {
      return res.status(404).json({ error: "Aucune activité trouvée." });
    }

    // ✅ 2. DEMANDER À L'IA D'ORGANISER + RÉDIGER
    const listeActivites = activites.map(a => 
      `- ID ${a.id}: ${a.nom} (${a.duree_min} min) — ${a.description}`
    ).join('\n');

    const completion = await groq.chat.completions.create({
      messages: [
        {
          role: "system",
          content: `Tu es un guide de voyage expert à Madagascar. Tu dois organiser des activités EXISTANTES en jours et rédiger un récit narratif captivant.

RÈGLES STRICTES :
1. Tu ne dois JAMAIS inventer d'activités. Utilise UNIQUEMENT les IDs fournis.
2. Répartis les activités sur ${jours} jours de manière logique.
3. Pour chaque jour, rédige un RÉCIT NARRATIF (2-3 phrases, style guide de voyage).
4. Ajoute 2-3 CONSEILS PRATIQUES par jour (adaptés au profil famille).
5. Réponds en JSON valide UNIQUEMENT.

FORMAT ATTENDU :
[
  {
    "jour": 1,
    "titre": "Titre évocateur du jour",
    "activite_ids": [5],
    "recit": "Le matin, après un petit-déjeuner...",
    "conseils": ["Crème solaire obligatoire", "Prévoir snacks"]
  }
]`
        },
        {
          role: "user",
          content: `Organise ces activités sur ${jours} jours pour ${adultes} adultes et ${enfants} enfants.

ACTIVITÉS DISPONIBLES :
${listeActivites}

Réponds en JSON valide avec les IDs fournis.`
        }
      ],
      model: "openai/gpt-oss-120b",
      temperature: 0.4,
    });

    const texteIA = completion.choices[0].message.content;
    console.log('🤖 Réponse IA brute:', texteIA.substring(0, 200) + '...');

    // ✅ 3. PARSER LA RÉPONSE IA
    let itineraireIA;
    try {
      const jsonString = texteIA.substring(texteIA.indexOf('['), texteIA.lastIndexOf(']') + 1);
      itineraireIA = JSON.parse(jsonString);
    } catch (parseError) {
      console.error('❌ Erreur parsing JSON IA:', parseError.message);
      return res.status(500).json({ error: "L'IA a renvoyé une réponse invalide." });
    }

    // ✅ 4. ASSEMBLER L'ITINÉRAIRE FINAL AVEC LES VRAIES DONNÉES
    const itineraireFinal = itineraireIA.map(jour => {
      const activitesJour = (jour.activite_ids || [])
        .map(id => activites.find(a => a.id === id))
        .filter(Boolean)
        .map(act => ({
          activite_id: act.id,
          nom: act.nom,
          description: act.description,
          duree_min: act.duree_min,
          categorie: act.categorie,
          inclus: act.inclus,
          non_inclus: act.non_inclus,
          prix_vente: Number(act.prix_vente) || 0,
          prix_enfant: Number(act.prix_enfant) || 0,
          photos_urls: act.photos_urls || [],
          effectif_min: act.effectif_min,
          effectif_max: act.effectif_max,
        }));

      return {
        jour: jour.jour,
        titre: jour.titre || `Jour ${jour.jour}`,
        recit: jour.recit || '',
        conseils: jour.conseils || [],
        activites: activitesJour,
      };
    });

    // ✅ 5. CALCULER LE PRIX TOTAL
    let totalEstime = 0;
    itineraireFinal.forEach(jour => {
      jour.activites.forEach(act => {
        totalEstime += (act.prix_vente * adultes) + (act.prix_enfant * enfants);
      });
    });

    // ✅ 6. SAUVEGARDER DANS LA TABLE itineraire
    let itineraireId = null;
    if (utilisateur_id) {
      const insertResult = await pool.query(`
        INSERT INTO itineraire (utilisateur_id, jours, adultes, enfants, contenu)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id
      `, [
        utilisateur_id,
        jours,
        adultes,
        enfants,
        JSON.stringify({ 
          jours: itineraireFinal,
          total_estime: totalEstime,
        })
      ]);
      itineraireId = insertResult.rows[0].id;
      console.log('✅ Itinéraire sauvegardé avec id:', itineraireId);
    }

    console.log('✅ Itinéraire généré:', itineraireFinal.length, 'jour(s)');
    console.log('💰 Total estimé:', totalEstime);

    res.json({ 
      itineraire: itineraireFinal,
      total_estime: totalEstime,
      itineraire_id: itineraireId,
    });

  } catch (error) {
    console.error("❌ Erreur API Groq:", error);
    res.status(500).json({ error: "L'IA n'a pas pu générer l'itinéraire." });
  }
});

module.exports = router;
