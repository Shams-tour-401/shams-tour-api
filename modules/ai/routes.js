// modules/ai/routes.js
const express = require('express');
const router = express.Router();
const OpenAI = require('openai');
const axios = require('axios'); // ✅ N'oublie pas axios (déjà présent normalement)

const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

// 1. Route pour générer l'itinéraire
router.post('/generer-sejour', async (req, res) => {
  try {
    const { jours, adultes, enfants, activitesChoisies } = req.body;

    if (!jours || !adultes) {
      return res.status(400).json({ error: "Paramètres manquants : jours et adultes sont requis." });
    }

    const completion = await groq.chat.completions.create({
      messages: [
        { 
          role: "system", 
          content: "Tu es un assistant de voyage. Tu dois ABSOLUMENT répondre sous forme d'un tableau JSON valide. Pas de texte avant ou après. Le format doit être : [{\"jour\": 1, \"titre\": \"Titre du jour\", \"activites\": [{\"nom\": \"Nom exact de l'activité\", \"description\": \"Courte description\", \"mot_cle_photo\": \"cave\"}]}]." 
        },
        { 
          role: "user", 
          content: `Génère un itinéraire de ${jours} jours pour ${adultes} adultes et ${enfants} enfants. Voici les activités OBLIGATOIRES que le client a choisies : ${activitesChoisies || 'Aucune'}. Organise ces activités jour par jour. Pour chaque activité, donne un mot-clé en anglais (ex: cave, beach, forest) pour trouver une photo sur Unsplash.` 
        }
      ],
      model: "openai/gpt-oss-120b",
      temperature: 0.2,
    });

    const texteIA = completion.choices[0].message.content;
    const jsonString = texteIA.substring(texteIA.indexOf('['), texteIA.lastIndexOf(']') + 1);
    const itineraire = JSON.parse(jsonString);

    res.json({ itineraire });

  } catch (error) {
    console.error("Erreur API Groq:", error);
    res.status(500).json({ error: "L'IA n'a pas pu générer l'itinéraire." });
  }
});

// 2. ✅ Route pour chercher les photos sur Unsplash
router.get('/photos', async (req, res) => {
  try {
    const { query } = req.query;
    if (!query) return res.json({ photos: [] });

    const response = await axios.get(`https://api.unsplash.com/search/photos`, {
      params: { 
        query: query, 
        per_page: 1, // On ne prend que la première photo
        client_id: process.env.UNSPLASH_ACCESS_KEY 
      },
    });

    // On extrait l'URL de la photo
    const photos = response.data.results.map(img => img.urls.regular);
    res.json({ photos });

  } catch (error) {
    console.error("Erreur Unsplash:", error.message);
    res.json({ photos: [] }); 
  }
});

module.exports = router;
