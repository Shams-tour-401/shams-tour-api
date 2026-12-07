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
    const { jours, adultes, enfants, envies } = req.body;

    if (!jours || !adultes) {
      return res.status(400).json({ error: "Paramètres manquants : jours et adultes sont requis." });
    }

    const completion = await groq.chat.completions.create({
      messages: [
        { 
          role: "system", 
          content: "Tu es un assistant de voyage pour Shams Tour à Madagascar. Propose un itinéraire concis, pratique et adapté à Majunga." 
        },
        { 
          role: "user", 
          content: `Génère un itinéraire de ${jours} jours pour ${adultes} adultes et ${enfants} enfants. Envies : ${envies || 'découverte'}.` 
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