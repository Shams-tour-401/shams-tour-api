// modules/ai/routes.js
const express = require('express');
const router = express.Router();
const OpenAI = require('openai');

// Initialisation du client Groq (compatible OpenAI)
const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

// POST /api/ai/generer-sejour
router.post('/generer-sejour', async (req, res) => {
  try {
    //  On récupère activitesChoisies
    const { jours, adultes, enfants, envies, activitesChoisies } = req.body; 

    if (!jours || !adultes) {
      return res.status(400).json({ error: "Paramètres manquants : jours et adultes sont requis." });
    }

    const completion = await groq.chat.completions.create({
      messages: [
        { 
          role: "system", 
          content: "Tu es un assistant de voyage pour Shams Tour à Madagascar. Tu dois organiser les activités que le client a choisies dans un planning jour par jour. Sois concis et pratique." 
        },
        { 
          role: "user", 
          content: `Génère un itinéraire de ${jours} jours pour ${adultes} adultes et ${enfants} enfants. 
          Voici les activités OBLIGATOIRES que le client a déjà choisies : ${activitesChoisies || 'Aucune'}. 
          Organise ces activités jour par jour, et complète avec des temps libres ou des repas.` 
        }
      ],
      model: "openai/gpt-oss-120b", 
      temperature: 0.7,
      max_tokens: 800,
    });

    res.json({ itineraire: completion.choices[0].message.content });

  } catch (error) {
    console.error("Erreur API Groq:", error);
    res.status(500).json({ error: "L'IA n'a pas pu générer l'itinéraire. Réessaie plus tard." });
  }
});

module.exports = router;
